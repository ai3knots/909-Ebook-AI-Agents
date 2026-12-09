import { getConversationDetails } from '@/lib/elevenlabs';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { findKeyDeep, findPhoneNumberDeep } from '../postCallSignature';
import { NormalizedPostCallPayload } from './types';

function extractVal(field: any): string | null {
  if (!field) return null;
  if (typeof field === 'string') return field.trim();
  if (field.value !== undefined && field.value !== null) return String(field.value).trim();
  return null;
}

export function formatTranscriptLines(transcript: any, agentLabel: string): string {
  if (!Array.isArray(transcript)) return '';
  return transcript
    .map((turn: any) => {
      const role = (turn.role || 'speaker') === 'agent' ? agentLabel : 'Caller';
      const msg = (turn.message || '').replace(/^"|"$/g, '').trim();
      return msg ? `${role}: ${msg}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

async function enrichWithElevenLabsDetails(
  rawBody: Record<string, any>,
  eventData: Record<string, any>,
  convId?: string
): Promise<Record<string, any>> {
  const baseDetails: Record<string, any> = { ...rawBody, ...eventData };
  if (!convId) return baseDetails;

  console.log(`🌐 [PostCallWebhook] Fetching latest conversation details from ElevenLabs for: ${convId}...`);
  const fetched = await getConversationDetails(convId);
  if (!fetched) {
    console.warn('⚠️ [PostCallWebhook] Could not fetch details from ElevenLabs API.');
    return baseDetails;
  }

  console.log('✅ [PostCallWebhook] Successfully fetched extra details from ElevenLabs API');
  return {
    ...baseDetails,
    ...fetched,
    metadata: { ...(baseDetails.metadata || {}), ...(fetched.metadata || {}) },
    analysis: { ...(baseDetails.analysis || {}), ...(fetched.analysis || {}) },
    conversation_initiation_metadata: {
      ...(baseDetails.conversation_initiation_metadata || {}),
      ...(fetched.conversation_initiation_metadata || {}),
    },
  };
}

function resolveSummaryText(
  details: Record<string, any>,
  oneLineSummary: string | null,
  finalStatus: 'failed' | 'completed'
): string {
  const detailedSummary =
    details.analysis?.transcript_summary ||
    details.transcript_summary ||
    details.analysis?.summary ||
    details.summary ||
    null;

  const direct = detailedSummary || oneLineSummary || details.call_summary_title || null;
  if (direct) return String(direct);

  const fallbackTranscript = formatTranscriptLines(details.transcript, 'AI Agent');
  if (fallbackTranscript) return fallbackTranscript;

  return finalStatus === 'failed'
    ? 'Call declined, unanswered, or disconnected.'
    : 'Call completed.';
}

/**
 * Unwraps, enriches (via ElevenLabs API), and normalizes all post-call webhook fields.
 */
export async function extractNormalizedPostCallPayload(
  rawBody: Record<string, any>
): Promise<NormalizedPostCallPayload> {
  const eventData = rawBody.data || rawBody;
  const convId: string | undefined =
    eventData.conversation_id ||
    eventData.conversationId ||
    eventData.id ||
    rawBody.conversation_id ||
    findKeyDeep(rawBody, ['conversation_id', 'conversationId', 'call_id', 'callId', 'id']) ||
    undefined;

  console.log(`🆔 [PostCallWebhook] Extracted Conversation ID: ${convId || 'Unknown'}`);
  const details = await enrichWithElevenLabsDetails(rawBody, eventData, convId);

  const rawPhone =
    details.phone_call?.external_number ||
    details.phone_call?.from ||
    details.phone_call?.to ||
    findPhoneNumberDeep(details) ||
    findPhoneNumberDeep(rawBody);
  const phoneNumber = String(rawPhone || '').trim();
  const last10 = phoneNumber.replace(/\D/g, '').slice(-10);

  const dataCollection =
    details.analysis?.data_collection_results ||
    details.data?.analysis?.data_collection_results ||
    details.data_collection_results ||
    findKeyDeep(details, ['data_collection_results', 'analysis']) ||
    {};

  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const val = extractVal(dataCollection[k]);
      if (val) return val;
    }
    return extractVal(findKeyDeep(details, keys));
  };

  const status = String(details.status || details.call_status || 'completed').toLowerCase();
  const isFailed = ['failed', 'canceled', 'no_answer', 'busy', 'error'].includes(status);
  const finalStatus: 'failed' | 'completed' = isFailed ? 'failed' : 'completed';
  const durationSecs = Number(
    details.metadata?.call_duration_secs || details.call_duration_secs || details.duration_secs || 0
  );

  const oneLineSummary = pick('one_line_summary');
  const outcome = pick('call_outcome') || finalStatus;
  const summaryText = resolveSummaryText(details, oneLineSummary, finalStatus);
  const transcriptText = formatTranscriptLines(details.transcript, 'Advisor');

  const preferredCallbackTime = pick('preferred_callback_time');
  const followUpContext = pick('follow_up_context');
  const callbackReq = pick('callback_requested');
  const followUpRequired =
    callbackReq === 'true' || callbackReq === 'yes' || Boolean(preferredCallbackTime) || Boolean(followUpContext);

  const dynamicVariables =
    details.conversation_initiation_metadata?.conversation_initiation_client_data?.dynamic_variables ||
    details.metadata?.dynamic_variables ||
    findKeyDeep(details, ['dynamic_variables']) ||
    {};

  const agentIdInCall = String(details.agent_id || rawBody.agent_id || dynamicVariables.agent_id || '').trim();
  const agentPhoneNumber = String(
    details.phone_call?.agent_number || details.metadata?.phone_call?.agent_number || ''
  ).replace(/\D/g, '');
  const liveDefaultDigits = LIVE_CHAT_ADVISOR.defaultOutboundPhone.replace(/\D/g, '').slice(-10);
  const isLiveInboundOrAgent =
    dynamicVariables.channel === 'live' ||
    agentIdInCall === 'agent_3501m6gr91wxfvsa15dasd21334d' ||
    agentIdInCall === LIVE_CHAT_ADVISOR.defaultVoiceAgentId ||
    agentPhoneNumber.endsWith('4704878977') ||
    (Boolean(liveDefaultDigits) && agentPhoneNumber.endsWith(liveDefaultDigits));

  const disconnectionReason = String(
    details.disconnection_reason ||
      details.metadata?.disconnection_reason ||
      details.metadata?.termination_reason ||
      details.phone_call?.disconnection_reason ||
      ''
  );

  const isVoicemailOrUnanswered =
    /voicemail|machine|answering_machine|unanswered|no[-_]answer|declined|busy/i.test(
      `${outcome} ${status} ${summaryText}`
    );

  return {
    rawBody,
    convId,
    details,
    phoneNumber,
    last10,
    outcome,
    lastCompletedStage: pick('last_completed_stage'),
    oneLineSummary,
    authorName: pick('author_name', 'caller_name'),
    bookTopic: pick('book_topic_or_title', 'book_topic'),
    writingStage: pick('writing_stage'),
    servicesDiscussed: pick('services_discussed'),
    followUpContext,
    confirmedEmail: pick('confirmed_email'),
    preferredCallbackTime,
    followUpRequired,
    status,
    isFailed,
    durationSecs,
    finalStatus,
    summaryText,
    transcriptText,
    disconnectionReason,
    isVoicemailOrUnanswered,
    dynamicVariables,
    isChat: dynamicVariables.is_chat === 'true' || dynamicVariables.is_chat === true,
    isLiveInboundOrAgent,
  };
}
