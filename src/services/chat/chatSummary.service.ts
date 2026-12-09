import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { HumanMessage } from '@langchain/core/messages';
import { validateEmail, validateUSPhoneNumber } from '@/agent/tools';
import { isPlaceholderName } from '@/lib/authorName';
import { fail, ok } from '@/lib/shared';
import {
  generateFollowUpEmailDraft,
  generateLeadContextEmailDraft,
  extractAuthorEmail,
} from './chatFollowUpEmail.service';

export interface ChatAnalysisResult {
  summary: string;
  authorName: string | null;
  email: string | null;
  phone: string | null;
  bookTopic: string | null;
  writingStage: string | null;
  servicesNeeded: string[];
  chatOutcome: string;
  leadSentiment?: string;
  recommendedAction?: string;
}

/* -------------------------------------------------------------------------- */
/* Helper Functions: Modular AI Analysis & Lead Linking                       */
/* -------------------------------------------------------------------------- */

/**
 * 1. Formats conversation message turns into clean readable transcript text for the LLM
 */
function formatTranscript(messages: any[]): string {
  return messages
    .map((m: any) => {
      const roleLabel =
        m.role === 'user' ? 'Customer' : m.role === 'admin' ? 'CRM Admin' : 'Emma (MPH Advisor)';
      return `${roleLabel}: ${m.content}`;
    })
    .join('\n');
}

/**
 * 2. Invokes Google Gemini 3.5 Flash-Lite to extract structured intelligence JSON
 */
async function invokeGeminiAnalysis(transcriptText: string, apiKey: string): Promise<ChatAnalysisResult> {
  const llm = createGeminiModel({
    apiKey,
    temperature: 0.3,
  });

  const prompt = `You are an expert CRM Intelligence Analyst for Marketing And Publishing House LLC (MPH).
Analyze this chat transcript between a website visitor / author and our chat consultant Emma.

Chat Transcript:
${transcriptText}

Output your analysis strictly in valid JSON format with this exact structure:
{
  "summary": "Concise 2-3 sentence executive summary of what was discussed, author needs, and status.",
  "authorName": "Extracted full name of author if mentioned by user (e.g. 'Kashif Ali') or null",
  "email": "Extracted email address if provided or null",
  "phone": "Extracted phone/mobile number if provided or null",
  "bookTopic": "Genre / Topic (e.g. Biography, Children's Book, Memoir) or null",
  "writingStage": "Stage (e.g. Completed Manuscript, Drafting, Idea, Published) or null",
  "servicesNeeded": ["list", "of", "services", "e.g. Editing, Cover Design, Formatting, Distribution"],
  "chatOutcome": "Short outcome e.g. Lead Captured / Follow-Up Scheduled / Discovery",
  "leadSentiment": "High Intent / Interested / Cautious / Casual",
  "recommendedAction": "Actionable next step for Senior Publishing Consultant Elizabeth"
}
Output ONLY the JSON object, without markdown ticks or additional commentary.`;

  const response = await llm.invoke([new HumanMessage(prompt)]);
  const rawContent = response.content.toString().trim();

  // Strip optional markdown ```json wrapper
  const cleanJson = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    return JSON.parse(cleanJson);
  } catch (err) {
    console.warn('Failed to parse Gemini summary JSON, using fallback text:', rawContent);
    return {
      summary: rawContent.slice(0, 300),
      authorName: null,
      email: null,
      phone: null,
      bookTopic: null,
      writingStage: null,
      servicesNeeded: [],
      chatOutcome: 'Inquiry / Discussion',
      leadSentiment: 'Casual',
      recommendedAction: 'Review chat transcript for follow-up.',
    };
  }
}

/**
 * 3. Checks extracted contact details and creates/links a Lead in MongoDB if not already linked
 */
async function createOrLinkLeadFromAnalysis(chat: any, analysis: ChatAnalysisResult): Promise<void> {
  if (chat.leadId) return;

  const emailCheck = analysis.email ? validateEmail(analysis.email) : { isValid: false };
  const phoneCheck = analysis.phone ? validateUSPhoneNumber(analysis.phone) : { isValid: false };

  if (!emailCheck.isValid && !phoneCheck.isValid) return;

  const names = (analysis.authorName || 'Web Author').trim().split(/\s+/);
  const firstName = names[0] || 'Web Author';
  const lastName = names.slice(1).join(' ');

  const newLead = await LeadModel.create({
    firstName,
    lastName,
    email: emailCheck.isValid ? emailCheck.cleanEmail : undefined,
    phoneNumber: phoneCheck.isValid ? phoneCheck.cleanPhone : 'Pending',
    bookTopic: analysis.bookTopic || undefined,
    writingStage: analysis.writingStage ? analysis.writingStage.toLowerCase().replace(/\s+/g, '_') : undefined,
    context: analysis.summary,
    status: 'manual',
    callStatus: 'pending',
  });

  await ChatLogModel.findByIdAndUpdate(chat._id, {
    $set: { leadId: newLead._id },
  });
  chat.leadId = newLead._id;
}

/**
 * 4. Saves the generated analysis and executive summary to the ChatLog document
 */
async function saveChatAnalysis(chat: any, analysis: ChatAnalysisResult): Promise<void> {
  const nextSummary = analysis.summary || chat.chatSummary;
  const nextOutcome = analysis.chatOutcome || chat.chatOutcome || 'Completed';

  const setFields: Record<string, any> = {
    chatSummary: nextSummary,
    chatOutcome: nextOutcome,
    'rawWebhookPayload.analysis': analysis,
    'rawWebhookPayload.lastSummarizedAt': new Date().toISOString(),
  };

  const analyzedName = analysis.authorName?.trim();
  if (analyzedName && !isPlaceholderName(analyzedName)) {
    const parts = analyzedName.split(/\s+/);
    setFields['rawWebhookPayload.visitor.name'] = analyzedName;
    setFields['rawWebhookPayload.visitor.firstName'] = parts[0] || analyzedName;
    setFields['rawWebhookPayload.visitor.lastName'] = parts.slice(1).join(' ');
  }

  await ChatLogModel.findByIdAndUpdate(chat._id, {
    $set: setFields,
  });

  chat.chatSummary = nextSummary;
  chat.chatOutcome = nextOutcome;
}

/* -------------------------------------------------------------------------- */
/* Public Service API                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Generate or refresh AI Summary for a specific chat log using Gemini 3.5 Flash-Lite.
 * Also extracts author contact details and auto-creates/links a Lead if available.
 */
export async function generateChatSummary(chatId: string) {
  try {
    await connectDB();
    const chat = await ChatLogModel.findById(chatId);
    if (!chat || !chat.messages || chat.messages.length === 0) {
      return fail('No messages found to summarize.');
    }

    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return fail('GEMINI_API key is not configured.');
    }

    // 1. Format transcript
    const transcriptText = formatTranscript(chat.messages);

    // 2. Invoke Gemini analysis
    const analysis = await invokeGeminiAnalysis(transcriptText, apiKey);

    // 3. Auto-create and link lead if contact info was extracted
    await createOrLinkLeadFromAnalysis(chat, analysis);

    // 4. Save analysis to ChatLog
    await saveChatAnalysis(chat, analysis);

    // 5. Automatically pre-generate consultant follow-up email draft if email was captured
    try {
      if (analysis.email || extractAuthorEmail(chat)) {
        await generateFollowUpEmailDraft(chat._id.toString());
        if (chat.leadId) {
          await generateLeadContextEmailDraft(chat.leadId.toString(), {
            mode: 'auto',
            triggerSource: 'chat_trigger',
            autoDispatchIfAllowed: true,
          });
        }
      }
    } catch (draftErr) {
      console.warn('Auto-generation of follow-up email draft skipped non-critically:', draftErr);
    }

    return ok({
      analysis,
      summary: chat.chatSummary,
      outcome: chat.chatOutcome,
    });
  } catch (error: unknown) {
    console.error('Error generating chat summary:', error);
    return fail(error, 'Failed to generate summary');
  }
}
