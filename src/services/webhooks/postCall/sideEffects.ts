import ChatLogModel from '@/models/ChatLog';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { formatDisplayPhoneNumber } from '@/lib/leadValidator';
import { NormalizedPostCallPayload } from './types';

const UNANSWERED_OUTCOMES = new Set([
  'no_answer',
  'busy',
  'busy_hangup',
  'voicemail',
  'failed',
  'canceled',
]);

async function findActiveLiveChatForMissedCall(lead: any, payload: NormalizedPostCallPayload) {
  const liveSessionId =
    payload.dynamicVariables.session_id ||
    payload.dynamicVariables.chat_session_id ||
    payload.details.metadata?.dynamic_variables?.session_id;

  if (liveSessionId) {
    const bySession = await ChatLogModel.findOne({ senderPsid: liveSessionId });
    if (bySession) return bySession;
  }
  if (lead?._id) {
    const byLead = await ChatLogModel.findOne({
      leadId: lead._id,
      platform: 'web',
      chatStatus: { $ne: 'completed' },
    }).sort({ updatedAt: -1 });
    if (byLead) return byLead;
  }
  if (!payload.last10) return null;

  return ChatLogModel.findOne({
    platform: 'web',
    chatStatus: { $ne: 'completed' },
    $or: [
      { 'messages.content': { $regex: payload.last10 } },
      { 'rawWebhookPayload.visitor.phone': { $regex: payload.last10 } },
    ],
  }).sort({ updatedAt: -1 });
}

/**
 * Triggers a contextual Live Chat LLM follow-up when an outbound voice call goes unanswered/voicemail.
 */
export async function notifyLiveChatOnUnansweredCall(
  lead: any,
  payload: NormalizedPostCallPayload
): Promise<void> {
  try {
    const isUnansweredOrFailed =
      payload.isFailed ||
      payload.isVoicemailOrUnanswered ||
      payload.finalStatus === 'failed' ||
      payload.durationSecs <= 12 ||
      UNANSWERED_OUTCOMES.has(payload.outcome.toLowerCase());

    if (!isUnansweredOrFailed) return;

    const targetChat = await findActiveLiveChatForMissedCall(lead, payload);
    if (!targetChat?.senderPsid) return;

    const alreadyNotified = (targetChat.messages || []).some(
      (m: any) =>
        m.role === 'agent' &&
        /tried to (?:dial|call|ring)|wasn't able to (?:reach|get through|connect)/i.test(m.content || '') &&
        m.timestamp &&
        new Date(m.timestamp).getTime() > Date.now() - 60 * 1000
    );
    if (alreadyNotified) return;

    const [{ executeNewLiveChatAgent }, activeCreds] = await Promise.all([
      import('@/chat_to_call/new_livechat'),
      getActiveChatToCallCredentials('live').catch(() => null),
    ]);

    const displayPhone = formatDisplayPhoneNumber(activeCreds?.phoneNumber);
    const projectTopic = payload.bookTopic || lead?.bookTopic || targetChat.chatSummary || 'their book project';

    const promptEvent = `[SYSTEM_EVENT: An outbound phone call to the author at ${payload.phoneNumber || lead?.phoneNumber || 'their number'} was just completed but went to VOICEMAIL / WAS NOT ANSWERED (Telephony status: "${payload.finalStatus}", outcome: "${payload.outcome}", duration: ${payload.durationSecs}s).
CRITICAL INSTRUCTION FOR YOUR RESPONSE:
1. Warmly let the author know you just tried dialing their number, but it went straight to voicemail or carrier screening.
2. Carrier Spam Filter Notice: Explain that mobile carrier spam filters often screen calls from unknown business lines.
3. Share MPH direct line: Provide our direct line ${displayPhone} and suggest they save it to their contacts so it rings right through, or they can call us directly on this number whenever convenient.
4. Keep it concise, friendly, acknowledge their book project (${projectTopic}), and let them know we can also continue right here in chat.]`;

    await executeNewLiveChatAgent({
      sessionId: targetChat.senderPsid,
      userMessage: promptEvent,
      skipPersistUserMessage: true,
    });

    await ChatLogModel.updateOne(
      { _id: targetChat._id },
      { $set: { chatOutcome: 'Call Missed / Unanswered', conversationStage: 'CALL_SCHEDULING' } }
    );
  } catch (err: any) {
    console.warn('⚠️ [PostCallWebhook] Non-blocking chat notification error:', err.message);
  }
}

/**
 * Prepares (or auto-dispatches when CRM Human Approval is OFF) a context-based post-call email.
 */
export async function preparePostCallContextEmail(params: {
  leadId?: string;
  resolvedOutcome: string;
  savedCallLogId?: string;
  convId?: string | null;
}): Promise<void> {
  try {
    const { leadId, resolvedOutcome, savedCallLogId, convId } = params;
    if (!leadId || resolvedOutcome.toLowerCase() === 'not_interested') return;

    const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
    const emailPrep = await generateLeadContextEmailDraft(leadId, {
      mode: 'auto',
      triggerSource: 'post_call_trigger',
      autoDispatchIfAllowed: true,
      callLogId: savedCallLogId,
      conversationId: convId || undefined,
    });

    if (emailPrep.success) {
      console.log(
        `📧 [PostCallWebhook] Context email prepared for Lead ${leadId} (outcome=${resolvedOutcome}, autoSent=${Boolean(emailPrep.autoSent)}, approvalRequired=${emailPrep.approvalRequired})`
      );
    }
  } catch (err: any) {
    console.warn('⚠️ [PostCallWebhook] Non-blocking context email generation skipped:', err.message);
  }
}
