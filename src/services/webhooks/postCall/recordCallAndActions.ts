import Lead from '@/models/Lead';
import CallLog from '@/models/CallLog';
import { updateFollowUpHistoryEntry } from '@/lib/followUpHistory';
import { executeIntelligentPostCallNextAction, PostCallIntelligenceResult } from '@/lib/postCallIntelligence';
import { scheduleFailedCallAutoRetry } from '@/lib/callRetryScheduler';
import { createSystemNotification } from '@/lib/notifications';
import { getAuthorName } from '@/lib/shared';
import { CallLogUpsertResult, NormalizedPostCallPayload, PostCallOutcomeContext } from './types';

/**
 * Creates or updates the CallLog document for a completed/failed ElevenLabs voice call.
 */
export async function upsertCallLog(
  lead: any,
  payload: NormalizedPostCallPayload
): Promise<CallLogUpsertResult> {
  const existingLog = payload.convId
    ? await CallLog.findOne({ elevenlabsConversationId: payload.convId })
    : null;

  const logFields = {
    leadId: lead._id,
    callStatus: payload.finalStatus,
    callDurationSecs: payload.durationSecs,
    elevenlabsConversationId: payload.convId,
    callSummary: payload.oneLineSummary || payload.summaryText,
    callOutcome: payload.outcome,
    lastCompletedStage: payload.lastCompletedStage || 'no_interaction',
    followUpRequired: payload.followUpRequired,
    preferredCallbackTime: payload.preferredCallbackTime || undefined,
    bookTopic: payload.bookTopic || lead?.bookTopic || undefined,
    writingStage: payload.writingStage || lead?.writingStage || undefined,
    servicesDiscussed: payload.servicesDiscussed || undefined,
    followUpContext: payload.followUpContext || undefined,
    confirmedEmail: payload.confirmedEmail || lead?.email || undefined,
    confirmedPhone: payload.phoneNumber || lead?.phoneNumber || undefined,
    callAnalysis: payload.details.analysis || undefined,
    rawWebhookPayload: payload.details,
  };

  if (existingLog) {
    await CallLog.updateOne({ _id: existingLog._id }, { $set: logFields });
    return { savedCallLogId: existingLog._id.toString(), existingScheduleToken: existingLog.scheduleToken };
  }

  const newLog = await CallLog.create(logFields);
  return { savedCallLogId: newLog._id.toString() };
}

/**
 * Updates followUpHistory entry and clears completed follow-up markers on the Lead.
 */
export async function syncFollowUpHistoryAndLeadStatus(params: {
  lead: any;
  payload: NormalizedPostCallPayload;
  geminiAnalysis: PostCallIntelligenceResult | null;
  callLogMeta: CallLogUpsertResult;
  preservePendingFollowUpState: boolean;
}): Promise<string | undefined> {
  const { lead, payload, geminiAnalysis, callLogMeta, preservePendingFollowUpState } = params;
  const completedStatus = payload.isVoicemailOrUnanswered
    ? 'voicemail'
    : geminiAnalysis?.disposition === 'agent_callback_requested'
      ? 'busy'
      : payload.finalStatus === 'failed'
        ? 'failed'
        : 'completed';

  const postCallErrorReason =
    payload.details.termination_reason ||
    payload.details.error ||
    (payload.finalStatus === 'failed' ? payload.summaryText : undefined);

  await updateFollowUpHistoryEntry({
    leadId: lead._id.toString(),
    scheduleToken: callLogMeta.existingScheduleToken || undefined,
    conversationId: payload.convId || undefined,
    callLogId: callLogMeta.savedCallLogId,
    status: completedStatus,
    durationSecs: payload.durationSecs,
    callOutcome: geminiAnalysis?.disposition || payload.outcome,
    outcomeSummary: payload.oneLineSummary || payload.summaryText,
    errorReason: postCallErrorReason || undefined,
    completedAt: new Date(),
  }).catch(() => null);

  if (!preservePendingFollowUpState && !payload.isVoicemailOrUnanswered) {
    await Lead.updateOne(
      { _id: lead._id },
      {
        $set: { followUpStatus: completedStatus === 'failed' ? 'failed' : 'completed' },
        $unset: { preferredCallbackTime: '', callDelayMinutes: '', activeScheduleToken: '' },
      }
    ).catch(() => null);
  }

  return postCallErrorReason;
}

/**
 * Dispatches system notifications plus either automated 3h failure retry OR
 * post-success Gemini intelligent next-action orchestration.
 */
export async function dispatchPostCallOutcomeActions(
  ctx: PostCallOutcomeContext,
  postCallErrorReason?: string
): Promise<void> {
  const { lead, payload, geminiAnalysis, savedCallLogId, postCallIsLiveLead, postCallScheduledExplicit } = ctx;
  const authorLabel = getAuthorName(lead, 'Author');
  const effectiveOutcome = geminiAnalysis?.disposition || payload.outcome;

  const isAnyCallFailure =
    payload.isFailed ||
    payload.isVoicemailOrUnanswered ||
    payload.finalStatus === 'failed' ||
    geminiAnalysis?.disposition === 'accidental_drop' ||
    geminiAnalysis?.disposition === 'client_hung_up' ||
    geminiAnalysis?.disposition === 'voicemail_or_unanswered';

  if (
    isAnyCallFailure &&
    !postCallScheduledExplicit &&
    geminiAnalysis?.disposition !== 'client_will_call_back' &&
    geminiAnalysis?.disposition !== 'not_interested'
  ) {
    await Promise.all([
      createSystemNotification({
        type: 'call_failed',
        severity: 'error',
        title: `Call Failed / Unreachable — ${authorLabel}`,
        message: postCallErrorReason || `Call attempt to ${lead.phoneNumber} ended as "${effectiveOutcome}".`,
        leadId: lead._id.toString(),
        callLogId: savedCallLogId,
        linkUrl: `/leads/${lead._id}`,
        metadata: {
          phoneNumber: lead.phoneNumber,
          outcome: effectiveOutcome,
          durationSecs: payload.durationSecs,
          errorReason: postCallErrorReason,
        },
        dedupeKey: savedCallLogId ? `call_failed_${savedCallLogId}` : `call_failed_${payload.convId}`,
      }),
      scheduleFailedCallAutoRetry({
        leadId: lead._id.toString(),
        callLogId: savedCallLogId,
        failureReason: postCallErrorReason || effectiveOutcome || payload.status,
        isLiveChannel: postCallIsLiveLead,
        triggerSource: 'failed_call_3h_retry',
      }),
    ]);
    return;
  }

  if (payload.finalStatus !== 'completed' || isAnyCallFailure) return;

  await createSystemNotification({
    type: 'call_completed',
    severity: 'success',
    title: `Call Completed — ${authorLabel}`,
    message: `Voice call connected (${payload.durationSecs}s). ${payload.oneLineSummary || payload.summaryText || 'Conversation completed.'}`.slice(0, 260),
    leadId: lead._id.toString(),
    callLogId: savedCallLogId,
    linkUrl: `/leads/${lead._id}`,
    metadata: { phoneNumber: lead.phoneNumber, outcome: effectiveOutcome, durationSecs: payload.durationSecs },
    dedupeKey: savedCallLogId ? `call_completed_${savedCallLogId}` : `call_completed_${payload.convId}`,
  });

  if (geminiAnalysis && payload.durationSecs > 5) {
    await executeIntelligentPostCallNextAction({
      leadId: lead._id.toString(),
      authorName: authorLabel,
      phoneNumber: lead.phoneNumber,
      callLogId: savedCallLogId,
      conversationId: payload.convId || undefined,
      durationSecs: payload.durationSecs,
      isLiveLead: postCallIsLiveLead,
      intelligence: geminiAnalysis,
    }).catch((err: any) =>
      console.warn('⚠️ [PostCallWebhook] Intelligent next-action error:', err?.message || err)
    );
  }
}
