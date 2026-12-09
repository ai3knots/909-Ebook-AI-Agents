import connectDB from '@/lib/mongodb';
import ChatLogModel, { IFollowUpEmailDraft } from '@/models/ChatLog';
import LeadModel, { ILeadEmailDraft, LeadEmailScenario } from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { HumanMessage } from '@langchain/core/messages';
import {
  fail,
  getAuthorName,
  getCurrentEstDateTime,
  getErrorMessage,
  normalizePhoneDigits,
} from '@/lib/shared';
import {
  CONSTANT_ADVISOR_TITLE,
  getEmailHumanApprovalRequired,
  isLegacyAdvisorPhone,
  resolveAdvisorContactConfig,
} from './advisorConfig';
import {
  extractAuthorEmail,
  extractAuthorName,
  formatTranscript,
  formatVoiceCallTranscript,
  stripTrailingEmailSignature,
} from './emailTextHelpers';
import {
  inspectLeadCallAndReachabilityState,
  LeadCallAndReachabilityState,
} from './reachabilityState';
import {
  buildChatFollowUpPrompt,
  buildDeterministicLeadContextEmail,
  buildLeadContextEmailPrompt,
  PlansScope,
} from './emailTemplates';
import { sendLeadContextEmail } from './emailDispatch';

async function findCrossSessionEmail(lead: any): Promise<string> {
  if (!lead.phoneNumber) return '';
  const last10 = normalizePhoneDigits(lead.phoneNumber).slice(-10);
  if (last10.length < 7) return '';

  const phoneMatchedChats = await ChatLogModel.find({
    $or: [
      { leadId: lead._id },
      { 'messages.content': { $regex: last10 } },
      { 'rawWebhookPayload.visitor.phone': { $regex: last10 } },
    ],
  })
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean();

  for (const c of phoneMatchedChats) {
    const found = extractAuthorEmail(c);
    if (found && found.includes('@')) return found.trim();
  }

  const matchedLead = (await LeadModel.findOne({
    _id: { $ne: lead._id },
    phoneNumber: { $regex: last10 },
    email: /@/,
  })
    .sort({ updatedAt: -1 })
    .select('email')
    .lean()) as { email?: string } | null;

  return matchedLead?.email && matchedLead.email.includes('@') ? matchedLead.email.trim() : '';
}

function isDuplicateCallLogDraft(
  lead: any,
  latestCall: any,
  targetCallLogId?: string,
  targetConversationId?: string
): boolean {
  if (!targetCallLogId && !targetConversationId) return false;
  const alreadyProcessedCallLog =
    latestCall?.contextEmailStatus === 'sent' || latestCall?.contextEmailStatus === 'drafted';
  const alreadyInEmailHistory = (lead.emailHistory || []).some(
    (h: any) =>
      (targetCallLogId && h?.sourceCallLogId === targetCallLogId) ||
      (targetConversationId && h?.sourceConversationId === targetConversationId)
  );
  const alreadyDraftedForCallLog =
    Boolean(lead.emailDraft) &&
    ['pending_approval', 'sent'].includes(String(lead.emailDraft?.status)) &&
    Boolean(
      (targetCallLogId && lead.emailDraft?.sourceCallLogId === targetCallLogId) ||
        (targetConversationId && lead.emailDraft?.sourceConversationId === targetConversationId)
    );
  return alreadyProcessedCallLog || alreadyInEmailHistory || alreadyDraftedForCallLog;
}

/**
 * Generates an executive follow-up email draft via Gemini Flash for a ChatLog.
 */
export async function generateFollowUpEmailDraft(
  chatId: string,
  options?: { force?: boolean }
): Promise<{ success: boolean; draft?: IFollowUpEmailDraft; error?: string }> {
  try {
    await connectDB();

    const chat = await ChatLogModel.findById(chatId);
    if (!chat) return { success: false, error: 'ChatLog document not found.' };

    const lead: any = chat.leadId ? await LeadModel.findById(chat.leadId).lean() : null;
    if (!options?.force && String(lead?.leadStanding || 'open').toLowerCase() === 'dead') {
      return { success: false, error: 'Lead is marked Dead — automated follow-up email skipped.' };
    }

    const email = extractAuthorEmail(chat, lead);
    if (!email) {
      return {
        success: false,
        error: 'Cannot generate follow-up email: No author email address was captured in this conversation.',
      };
    }

    const isLiveChannel = Boolean(chat.platform === 'web' || chat.chatType === 'Live');
    const contact = await resolveAdvisorContactConfig(isLiveChannel ? 'live' : 'smm');

    if (chat.followUpEmailDraft?.body && !options?.force && chat.followUpEmailDraft.status !== 'none') {
      const existing = chat.followUpEmailDraft;
      const existingBody = existing.body || '';
      const cleanedExistingBody = stripTrailingEmailSignature(
        existingBody,
        contact.advisorEmail,
        contact.advisorPhone
      );
      if (
        existing.advisorEmail !== contact.advisorEmail ||
        isLegacyAdvisorPhone(existing.advisorPhone) ||
        existing.advisorPhone !== contact.advisorPhone ||
        cleanedExistingBody !== existingBody
      ) {
        existing.advisorName = contact.advisorName;
        existing.advisorPhone = contact.advisorPhone;
        existing.advisorEmail = contact.advisorEmail;
        existing.ccEmail = existing.ccEmail || contact.ccEmail;
        existing.body = cleanedExistingBody;
        await chat.save();
      }
      return { success: true, draft: existing };
    }

    const authorName = extractAuthorName(chat, lead);
    const fallbackSubject = `Following up on your book – Marketing & Publishing House`;
    const fallbackBody = `Hi ${authorName !== 'Author' ? authorName : 'there'},

This is ${contact.advisorName}, ${CONSTANT_ADVISOR_TITLE} assigned to your book at Marketing and Publishing House.

We had words on chat earlier regarding your manuscript. Please save my direct email and phone number listed below.

Let me know when will be a good time to connect with you over a call or email to discuss more about your book vision, so accordingly I can guide you and let you know the best possibilities for your book.

Looking forward to speaking with you!`;

    let subject = fallbackSubject;
    let body = fallbackBody;
    const apiKey = getGeminiApiKey();

    if (apiKey) {
      const llm = createGeminiModel({ apiKey, temperature: 0.3 });
      const prompt = buildChatFollowUpPrompt({
        advisorName: contact.advisorName,
        advisorPhone: contact.advisorPhone,
        advisorEmail: contact.advisorEmail,
        authorName,
        authorEmail: email,
        transcriptText: formatTranscript(chat.messages || [], contact.advisorName),
        currentDateTimeEst: getCurrentEstDateTime(),
      });

      const response = await llm.invoke([new HumanMessage(prompt)]);
      const cleanJson = response.content
        .toString()
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      try {
        const parsed = JSON.parse(cleanJson);
        subject = parsed.subject || fallbackSubject;
        body = stripTrailingEmailSignature(
          parsed.body || fallbackBody,
          contact.advisorEmail,
          contact.advisorPhone
        );
      } catch {
        // Keep deterministic fallback
      }
    }

    const draft: IFollowUpEmailDraft = {
      status: 'draft_ready',
      recipientEmail: email,
      recipientName: authorName,
      subject,
      body,
      advisorName: contact.advisorName,
      advisorPhone: contact.advisorPhone,
      advisorEmail: contact.advisorEmail,
      ccEmail: contact.ccEmail,
      generatedBy: options?.force ? 'manual_regenerate' : 'llm_auto',
      generatedAt: new Date(),
    };

    chat.followUpEmailDraft = draft;
    await chat.save();
    return { success: true, draft };
  } catch (error: unknown) {
    console.error('Error generating follow-up email draft:', error);
    return fail(error, 'Failed to generate follow-up email draft.');
  }
}

/**
 * Dismisses a draft if admin decides not to send.
 */
export async function dismissFollowUpEmailDraft(chatId: string) {
  await connectDB();
  await ChatLogModel.findByIdAndUpdate(chatId, {
    $set: { 'followUpEmailDraft.status': 'dismissed' },
  });
  return { success: true };
}

/**
 * Generates a context-based email draft for a Lead, explicitly stating whether
 * a call is scheduled or not scheduled / unreachable, and optionally auto-sending
 * when CRM Human Approval (`emailHumanApprovalRequired`) is switched OFF.
 */
export async function generateLeadContextEmailDraft(
  leadId: string,
  options?: {
    mode?: 'auto' | LeadEmailScenario;
    customInstruction?: string;
    includePrices?: boolean;
    selectedPlan?: PlansScope;
    triggerSource?: 'llm_auto' | 'manual_regenerate' | 'post_call_trigger' | 'chat_trigger';
    autoDispatchIfAllowed?: boolean;
    callLogId?: string;
    conversationId?: string;
  }
): Promise<{
  success: boolean;
  draft?: ILeadEmailDraft;
  autoSent?: boolean;
  skippedDuplicateCallLog?: boolean;
  state?: LeadCallAndReachabilityState;
  approvalRequired?: boolean;
  error?: string;
}> {
  try {
    await connectDB();
    const lead = await LeadModel.findById(leadId);
    if (!lead) return { success: false, error: 'Lead not found.' };

    const isAutomatedTrigger =
      Boolean(options?.autoDispatchIfAllowed) ||
      options?.triggerSource === 'post_call_trigger' ||
      options?.triggerSource === 'chat_trigger';

    if (
      isAutomatedTrigger &&
      String((lead as any).leadStanding || 'open').toLowerCase() === 'dead'
    ) {
      return { success: false, error: 'Lead is marked Dead — automated email action skipped.' };
    }

    const [latestChat, latestCall, approvalRequired] = await Promise.all([
      ChatLogModel.findOne({
        $or: [{ leadId: lead._id }, ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : [])],
      }).sort({ updatedAt: -1 }),
      options?.callLogId
        ? CallLogModel.findById(options.callLogId).lean()
        : CallLogModel.findOne({ leadId: lead._id }).sort({ createdAt: -1 }).lean(),
      getEmailHumanApprovalRequired(),
    ]);

    const state = inspectLeadCallAndReachabilityState(lead, latestCall, latestChat);
    const resolvedScenario: LeadEmailScenario =
      options?.mode && options.mode !== 'auto' ? options.mode : state.detectedScenario;

    const targetCallLogId =
      options?.callLogId || (latestCall?._id ? String(latestCall._id) : undefined);
    const targetConversationId =
      options?.conversationId ||
      latestCall?.elevenlabsConversationId ||
      lead.lastConversationId ||
      undefined;

    if (
      options?.triggerSource !== 'manual_regenerate' &&
      isDuplicateCallLogDraft(lead, latestCall, targetCallLogId, targetConversationId)
    ) {
      console.log(
        `🛡️ [LeadContextEmail] Skipping duplicate email generation for CallLog ${targetCallLogId || targetConversationId}`
      );
      return {
        success: true,
        draft: lead.emailDraft,
        autoSent: false,
        skippedDuplicateCallLog: true,
        state,
        approvalRequired,
      };
    }

    let extractedEmail = extractAuthorEmail(latestChat, lead) || '';
    if (!extractedEmail) {
      extractedEmail = await findCrossSessionEmail(lead);
      if (extractedEmail && (!lead.email || !lead.email.includes('@'))) {
        lead.email = extractedEmail;
      }
    }

    const authorName =
      getAuthorName(lead, '') || extractAuthorName(latestChat, lead) || 'Author';
    const includePrices = options?.includePrices !== false;
    const selectedPlan: PlansScope = options?.selectedPlan || 'all';
    const isLiveChannel = Boolean(
      latestChat?.platform === 'web' ||
        latestChat?.chatType === 'Live' ||
        !latestChat ||
        (lead.leadSource && /live chat|ppc|website|signup/i.test(lead.leadSource))
    );

    const contact = await resolveAdvisorContactConfig(isLiveChannel ? 'live' : 'smm');
    const transcriptText = latestChat?.messages?.length
      ? formatTranscript(latestChat.messages.slice(-25), contact.advisorName)
      : 'No recorded live chat messages.';
    const voiceTranscriptText = formatVoiceCallTranscript(
      latestCall,
      authorName,
      contact.advisorName
    );
    const humanNotesText =
      Array.isArray(lead.humanNotes) && lead.humanNotes.length > 0
        ? lead.humanNotes.map((n: any) => `- ${n.content}`).join('\n')
        : 'None';
    const agentNotesText =
      Array.isArray(lead.agentNotes) && lead.agentNotes.length > 0
        ? lead.agentNotes.map((n: any) => `- ${n.content}`).join('\n')
        : 'None';

    let generatedSubject = '';
    let generatedBody = '';
    const apiKey = getGeminiApiKey();

    if (apiKey) {
      try {
        const llm = createGeminiModel({ apiKey, temperature: 0.35 });
        const prompt = buildLeadContextEmailPrompt({
          advisorName: contact.advisorName,
          advisorPhone: contact.advisorPhone,
          advisorEmail: contact.advisorEmail,
          authorName,
          extractedEmail,
          lead,
          latestCall,
          state,
          resolvedScenario,
          includePrices,
          selectedPlan,
          isLiveChannel,
          customInstruction: options?.customInstruction,
          transcriptText,
          voiceTranscriptText,
          humanNotesText,
          agentNotesText,
          currentDateTimeEst: getCurrentEstDateTime(),
        });

        const response = await llm.invoke([new HumanMessage(prompt)]);
        const cleanJson = response.content
          .toString()
          .trim()
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const parsed = JSON.parse(cleanJson);
        generatedSubject = String(parsed.subject || '').trim();
        generatedBody = stripTrailingEmailSignature(
          String(parsed.body || '').trim(),
          contact.advisorEmail,
          contact.advisorPhone
        );
      } catch (llmErr: unknown) {
        console.warn(
          '⚠️ [LeadContextEmail] Gemini generation failed, using deterministic fallback:',
          getErrorMessage(llmErr)
        );
      }
    }

    if (!generatedSubject || !generatedBody) {
      const fallback = buildDeterministicLeadContextEmail({
        authorName,
        bookTopic: lead.bookTopic,
        writingStage: lead.writingStage,
        scenario: resolvedScenario,
        isCallScheduled: state.isCallScheduled,
        scheduledTimeText: state.scheduledTimeText,
        resolvedAdvisorEmail: contact.advisorEmail,
        resolvedAdvisorPhone: contact.advisorPhone,
        resolvedAdvisorName: contact.advisorName,
        customInstruction: options?.customInstruction,
        includePrices,
        selectedPlan,
        isLiveChannel,
      });
      generatedSubject = generatedSubject || fallback.subject;
      generatedBody = generatedBody || fallback.body;
    }

    const draft: ILeadEmailDraft = {
      status: 'pending_approval',
      recipientEmail: extractedEmail || lead.emailDraft?.recipientEmail || '',
      recipientName: authorName,
      subject: generatedSubject,
      body: generatedBody,
      advisorName: contact.advisorName,
      advisorPhone: contact.advisorPhone,
      advisorEmail: contact.advisorEmail,
      ccEmail: contact.ccEmail,
      scenario: resolvedScenario,
      callScheduledState: state.callScheduledState,
      scheduledTimeText: state.scheduledTimeText,
      sourceCallLogId: targetCallLogId,
      sourceConversationId: targetConversationId,
      generatedBy: options?.triggerSource || 'manual_regenerate',
      generatedAt: new Date(),
    };

    if (
      options?.autoDispatchIfAllowed &&
      !approvalRequired &&
      extractedEmail &&
      extractedEmail.includes('@') &&
      lead.emailDraft?.status !== 'sent'
    ) {
      const sendRes = await sendLeadContextEmail({
        leadId: lead._id.toString(),
        chatId: latestChat?._id ? latestChat._id.toString() : undefined,
        to: extractedEmail,
        recipientName: authorName,
        subject: generatedSubject,
        body: generatedBody,
        advisorPhone: contact.advisorPhone,
        advisorEmail: contact.advisorEmail,
        cc: contact.ccEmail,
        scenario: resolvedScenario,
        callScheduledState: state.callScheduledState,
        scheduledTimeText: state.scheduledTimeText,
        sourceCallLogId: targetCallLogId,
        sourceConversationId: targetConversationId,
        sentBy: 'alex_auto',
      });
      if (sendRes.success) {
        if (targetCallLogId) {
          await CallLogModel.updateOne(
            { _id: targetCallLogId },
            { $set: { contextEmailStatus: 'sent', contextEmailProcessedAt: new Date() } }
          ).catch(() => null);
        }
        return {
          success: true,
          draft: { ...draft, status: 'sent', sentAt: sendRes.sentAt, sentBy: 'alex_auto' },
          autoSent: true,
          state,
          approvalRequired,
        };
      }
    }

    lead.emailDraft = draft;
    await lead.save();

    if (targetCallLogId) {
      await CallLogModel.updateOne(
        { _id: targetCallLogId },
        { $set: { contextEmailStatus: 'drafted', contextEmailProcessedAt: new Date() } }
      ).catch(() => null);
    }

    if (options?.triggerSource !== 'manual_regenerate') {
      const { createSystemNotification } = await import('@/lib/notifications');
      await createSystemNotification({
        type: 'email_drafted',
        severity: 'info',
        title: `Email Draft Ready — ${authorName}`,
        message: `AI prepared a "${resolvedScenario.replace(/_/g, ' ')}" email draft${extractedEmail ? ` for ${extractedEmail}` : ''} (Human Approval required).`,
        leadId: String(lead._id),
        callLogId: targetCallLogId,
        chatId: latestChat?._id ? String(latestChat._id) : undefined,
        linkUrl: `/leads/${lead._id}`,
        metadata: {
          scenario: resolvedScenario,
          recipientEmail: extractedEmail || null,
          subject: generatedSubject,
        },
        dedupeKey: targetCallLogId ? `email_draft_${targetCallLogId}` : undefined,
      }).catch(() => null);
    }

    if (latestChat && extractedEmail) {
      latestChat.followUpEmailDraft = {
        status: 'draft_ready',
        recipientEmail: extractedEmail,
        recipientName: authorName,
        subject: generatedSubject,
        body: generatedBody,
        advisorName: contact.advisorName,
        advisorPhone: contact.advisorPhone,
        advisorEmail: contact.advisorEmail,
        ccEmail: contact.ccEmail,
        generatedBy: options?.triggerSource === 'manual_regenerate' ? 'manual_regenerate' : 'llm_auto',
        generatedAt: new Date(),
      };
      await latestChat.save().catch(() => null);
    }

    return { success: true, draft, autoSent: false, state, approvalRequired };
  } catch (error: unknown) {
    console.error('❌ [LeadContextEmail] Error generating draft:', error);
    return fail(error, 'Failed to generate context email.');
  }
}
