import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { fetchMetaProfile } from '@/lib/metaProfile';
import { getChatAuthorDetails, extractAuthorNameFromMessages, isPlaceholderName } from '@/lib/authorName';
import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { HumanMessage } from '@langchain/core/messages';
import { fail, getErrorMessage, ok, serializeDoc } from '@/lib/shared';

export interface ResolvedAuthorData {
  resolvedName: string;
  resolvedProfilePic: string | null;
  resolvedUsername: string | null;
  source: string;
}

/* -------------------------------------------------------------------------- */
/* Helper Functions: Individual Author Resolution Strategies                 */
/* -------------------------------------------------------------------------- */

/**
 * 1. Resolves author name & profile from Meta Graph API using the recipient PSID/IGSID
 */
async function resolveFromMetaGraph(
  psid?: string,
  platform: 'messenger' | 'instagram' | 'web' | string = 'messenger'
): Promise<{ name: string; profilePic: string | null; username: string | null } | null> {
  if (!psid || !/^\d{10,25}$/.test(psid) || platform === 'web') return null;

  const targetPlatform: 'messenger' | 'instagram' = platform === 'instagram' ? 'instagram' : 'messenger';

  try {
    const profile = await fetchMetaProfile(psid, targetPlatform);
    if (profile && profile.fullName && !isPlaceholderName(profile.fullName)) {
      return {
        name: profile.fullName,
        profilePic: profile.profilePic || null,
        username: profile.username || null,
      };
    }
  } catch (e: unknown) {
    console.warn(`[AuthorSync] Meta profile lookup skipped for ${psid}:`, getErrorMessage(e));
  }
  return null;
}

/**
 * 2. Scans conversation message transcripts for self-introductions (e.g. "My name is John")
 */
function resolveFromTranscript(messages?: any[]): string | null {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const extracted = extractAuthorNameFromMessages(messages);
  return extracted && !isPlaceholderName(extracted) ? extracted : null;
}

/**
 * 3. Checks previously saved Gemini AI analysis on the ChatLog
 */
function resolveFromSavedAnalysis(rawWebhookPayload?: any): string | null {
  const analysisName = rawWebhookPayload?.analysis?.authorName?.trim();
  return analysisName && !isPlaceholderName(analysisName) ? analysisName : null;
}

/**
 * 4. Runs fast Gemini 3.5 Flash-Lite extraction on customer chat messages
 */
async function resolveFromGeminiAi(messages?: any[]): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey || !Array.isArray(messages) || messages.length < 1) return null;

  try {
    const userTexts = messages
      .filter((m: any) => m.role === 'user')
      .map((m: any) => m.content)
      .join('\n');

    if (userTexts.length < 5) return null;

    const llm = createGeminiModel({
      apiKey,
      temperature: 0.1,
    });

    const prompt = `From these customer chat messages, extract the human customer's full name if they stated it, mentioned it, or signed off with it.
Customer messages:
${userTexts}

If a real human person's name is present, return ONLY the full name (e.g. "Kashif Ali"). If no name was mentioned, return "NONE". Do not return any other text.`;

    const res = await llm.invoke([new HumanMessage(prompt)]);
    const extracted = res.content.toString().trim().replace(/["']/g, '');

    if (extracted && extracted !== 'NONE' && !isPlaceholderName(extracted) && extracted.length < 50) {
      return extracted;
    }
  } catch {
    // Continue fallback chain on AI error
  }
  return null;
}

/**
 * Orchestrates all 4 resolution strategies in order of accuracy and reliability
 */
async function resolveChatAuthor(chat: any): Promise<ResolvedAuthorData | null> {
  const currentAuthor = getChatAuthorDetails(chat);

  // If author is already a confirmed real name
  if (currentAuthor.isRealName) {
    if (!chat.rawWebhookPayload?.visitor?.name && currentAuthor.displayName) {
      return {
        resolvedName: currentAuthor.displayName,
        resolvedProfilePic: currentAuthor.profilePic,
        resolvedUsername: currentAuthor.username,
        source: 'already_real',
      };
    }
    return null;
  }

  // Strategy 1: Meta Graph API (highest fidelity for social channels)
  const metaResult = await resolveFromMetaGraph(chat.senderPsid, chat.platform);
  if (metaResult) {
    return {
      resolvedName: metaResult.name,
      resolvedProfilePic: metaResult.profilePic,
      resolvedUsername: metaResult.username,
      source: 'meta',
    };
  }

  // Strategy 2: Transcript introduction patterns
  const transcriptName = resolveFromTranscript(chat.messages);
  if (transcriptName) {
    return {
      resolvedName: transcriptName,
      resolvedProfilePic: null,
      resolvedUsername: null,
      source: 'transcript',
    };
  }

  // Strategy 3: Previously saved Gemini analysis
  const savedAnalysisName = resolveFromSavedAnalysis(chat.rawWebhookPayload);
  if (savedAnalysisName) {
    return {
      resolvedName: savedAnalysisName,
      resolvedProfilePic: null,
      resolvedUsername: null,
      source: 'analysis',
    };
  }

  // Strategy 4: Fast on-demand Gemini AI extraction
  const aiExtractedName = await resolveFromGeminiAi(chat.messages);
  if (aiExtractedName) {
    return {
      resolvedName: aiExtractedName,
      resolvedProfilePic: null,
      resolvedUsername: null,
      source: 'ai_extraction',
    };
  }

  return null;
}

/**
 * Persists resolved author details to MongoDB ChatLog and linked LeadModel
 */
async function applyAuthorToChatAndLead(
  chat: any,
  data: { name: string; profilePic?: string | null; username?: string | null }
): Promise<void> {
  const names = data.name.trim().split(/\s+/);
  const firstName = names[0] || data.name.trim();
  const lastName = names.slice(1).join(' ');

  const visitorSetFields: Record<string, any> = {
    'rawWebhookPayload.visitor.name': data.name.trim(),
    'rawWebhookPayload.visitor.firstName': firstName,
    'rawWebhookPayload.visitor.lastName': lastName,
    'rawWebhookPayload.visitor.platform': chat.platform,
    'rawWebhookPayload.visitor.psid': chat.senderPsid,
  };
  if (data.username) visitorSetFields['rawWebhookPayload.visitor.username'] = data.username;
  if (data.profilePic) visitorSetFields['rawWebhookPayload.visitor.profilePic'] = data.profilePic;

  if (chat.leadId) {
    await LeadModel.findByIdAndUpdate(chat.leadId, {
      $set: {
        firstName,
        lastName,
        ...(data.profilePic ? { profilePic: data.profilePic } : {}),
        ...(data.username ? { socialUsername: data.username } : {}),
      },
    });
  }

  await ChatLogModel.findByIdAndUpdate(chat._id, { $set: visitorSetFields });
}

/* -------------------------------------------------------------------------- */
/* Public Service API                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Scans all historical chats in MongoDB and attempts to resolve and backfill real author names
 */
export async function syncAllAuthorNames() {
  try {
    await connectDB();
    const chats = await ChatLogModel.find().populate('leadId');
    let updatedCount = 0;

    for (const chat of chats) {
      const resolved = await resolveChatAuthor(chat);
      if (resolved) {
        await applyAuthorToChatAndLead(chat, {
          name: resolved.resolvedName,
          profilePic: resolved.resolvedProfilePic,
          username: resolved.resolvedUsername,
        });
        updatedCount++;
      }
    }

    return ok({ updatedCount, totalCount: chats.length });
  } catch (error: unknown) {
    console.error('Error syncing chat author names:', error);
    return fail(error, 'Failed to sync chat author names');
  }
}

/**
 * Manually update or edit an author's name for a specific chat log in the CRM
 */
export async function updateAuthorName(chatId: string, newAuthorName: string) {
  const trimmed = (newAuthorName || '').trim();
  if (!trimmed || trimmed.length < 2) {
    return fail('Please enter a valid author name (at least 2 letters).');
  }

  try {
    await connectDB();
    const chat = await ChatLogModel.findById(chatId);
    if (!chat) {
      return fail('Chat not found');
    }

    await applyAuthorToChatAndLead(chat, { name: trimmed });
    return ok({ name: trimmed });
  } catch (error: unknown) {
    return fail(error, 'Failed to update author name');
  }
}

/**
 * Syncs/refreshes the author details for a SINGLE chat on-demand
 */
export async function syncSingleAuthor(chatId: string) {
  try {
    await connectDB();
    const chat = await ChatLogModel.findById(chatId).populate('leadId');
    if (!chat) {
      return fail('Chat not found');
    }

    const resolved = await resolveChatAuthor(chat);
    if (resolved) {
      await applyAuthorToChatAndLead(chat, {
        name: resolved.resolvedName,
        profilePic: resolved.resolvedProfilePic,
        username: resolved.resolvedUsername,
      });
    }

    const updated = await ChatLogModel.findById(chatId).populate('leadId').lean();

    return ok({
      resolvedName: resolved?.resolvedName || getChatAuthorDetails(updated).displayName,
      source: resolved?.source || 'none',
      chat: serializeDoc(updated),
    });
  } catch (error: unknown) {
    console.error('Error in syncSingleAuthor:', error);
    return fail(error, 'Failed to sync author details');
  }
}
