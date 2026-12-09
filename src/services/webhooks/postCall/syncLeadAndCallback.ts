import Lead from '@/models/Lead';
import { inngest } from '@/inngest/client';
import { parseScheduleRequest } from '@/lib/dateParser';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { recordFollowUpScheduled } from '@/lib/followUpHistory';
import { PostCallIntelligenceResult } from '@/lib/postCallIntelligence';
import { createSystemNotification } from '@/lib/notifications';
import { requestBillingResume } from '@/services/billing/billingState.service';
import { isWebsiteLiveLead } from '@/lib/callGreetingBuilder';
import { formatDigitFlexiblePhoneRegex, isPlaceholderValue } from '../postCallSignature';
import { EffectiveLeadFields, LeadSyncResult, NormalizedPostCallPayload } from './types';

function resolveEffectiveLeadFields(
  payload: NormalizedPostCallPayload,
  geminiAnalysis: PostCallIntelligenceResult | null
): EffectiveLeadFields {
  const pickReal = (a?: string | null, b?: string | null) =>
    (!isPlaceholderValue(a) ? a : null) || (!isPlaceholderValue(b) ? b : null) || null;

  const email =
    (payload.confirmedEmail?.includes('@') ? payload.confirmedEmail : null) ||
    (geminiAnalysis?.extractedEmail?.includes('@') ? geminiAnalysis.extractedEmail : null);

  const aiIntelligenceNote = geminiAnalysis?.humanOperatorNote
    ? `[AI Call Intelligence — ${geminiAnalysis.disposition}${
        geminiAnalysis.recommendManualRedial ? ' | Manual Redial Recommended (Human Approval Required)' : ''
      }]: ${geminiAnalysis.humanOperatorNote}`
    : payload.followUpContext || null;

  return {
    authorName: pickReal(payload.authorName, geminiAnalysis?.extractedAuthorName),
    bookTopic: pickReal(payload.bookTopic, geminiAnalysis?.extractedBookTopic),
    writingStage: pickReal(payload.writingStage, geminiAnalysis?.extractedWritingStage),
    email,
    aiIntelligenceNote,
  };
}

async function createInboundLead(
  payload: NormalizedPostCallPayload,
  fields: EffectiveLeadFields,
  geminiAnalysis: PostCallIntelligenceResult | null
) {
  const initialFollowUpStatus =
    geminiAnalysis?.disposition === 'accidental_drop'
      ? 'manual_redial_recommended'
      : geminiAnalysis?.disposition === 'client_will_call_back'
        ? 'awaiting_client_callback'
        : geminiAnalysis?.disposition === 'client_hung_up'
          ? 'manual_review_required'
          : payload.followUpRequired
            ? 'callback_requested'
            : 'none';

  return Lead.create({
    firstName: fields.authorName || 'Inbound Caller',
    lastName: '',
    phoneNumber: payload.phoneNumber.startsWith('+') ? payload.phoneNumber : `+1${payload.last10}`,
    email: fields.email || undefined,
    bookTopic: fields.bookTopic || undefined,
    writingStage: fields.writingStage || undefined,
    callType: 'manual',
    source: 'inbound',
    leadSource: payload.isLiveInboundOrAgent ? 'Website Live Chat (Inbound)' : undefined,
    status: geminiAnalysis?.recommendManualRedial ? 'dropped_needs_review' : 'new',
    callStatus: payload.finalStatus,
    elevenlabsConversationId: payload.convId,
    callSummary: payload.summaryText,
    lastCallOutcome: geminiAnalysis?.disposition || payload.outcome,
    lastCallSummary: payload.summaryText,
    lastConversationId: payload.convId,
    lastCompletedStage: payload.lastCompletedStage || 'no_interaction',
    context: fields.aiIntelligenceNote
      ? `${fields.aiIntelligenceNote}\nSummary: ${payload.summaryText}`.trim()
      : payload.summaryText || undefined,
    followUpNotes: fields.aiIntelligenceNote || payload.followUpContext || undefined,
    preferredCallbackTime: geminiAnalysis?.explicitCallbackTime || payload.preferredCallbackTime || undefined,
    followUpStatus: initialFollowUpStatus,
  });
}

function buildExistingLeadUpdates(
  lead: any,
  payload: NormalizedPostCallPayload,
  fields: EffectiveLeadFields,
  geminiAnalysis: PostCallIntelligenceResult | null
): { updates: Record<string, any>; preservePending: boolean; explicitAgentCallbackTime: string | null } {
  const resolvedOutcome = geminiAnalysis?.disposition || payload.outcome;
  const updates: Record<string, any> = {
    callStatus: payload.finalStatus,
    callSummary: payload.summaryText,
    lastCallOutcome: resolvedOutcome,
    lastCallSummary: payload.summaryText,
    lastConversationId: payload.convId,
    lastCompletedStage: payload.lastCompletedStage || lead.lastCompletedStage || 'no_interaction',
  };

  if (payload.isLiveInboundOrAgent && !lead.leadSource) {
    updates.leadSource = 'Website Live Chat (Inbound)';
  }
  if (fields.authorName && isPlaceholderValue(lead.firstName)) updates.firstName = fields.authorName;
  if (fields.email && (!String(lead.email || '').includes('@') || isPlaceholderValue(lead.email))) {
    updates.email = fields.email;
  }
  if (fields.bookTopic && (isPlaceholderValue(lead.bookTopic) || fields.bookTopic !== lead.bookTopic)) {
    updates.bookTopic = fields.bookTopic;
  }
  if (fields.writingStage && (isPlaceholderValue(lead.writingStage) || fields.writingStage !== lead.writingStage)) {
    updates.writingStage = fields.writingStage;
  }

  const mergedNote = [payload.followUpContext, fields.aiIntelligenceNote].filter(Boolean).join(' | ');
  if (mergedNote) {
    updates.context = buildLeadConversationContext({
      objectiveNote: mergedNote,
      existingContext: lead.context,
      agentNotes: lead.agentNotes,
    });
    updates.followUpNotes = mergedNote;
  } else if (payload.summaryText && !lead.context) {
    updates.context = payload.summaryText;
  }

  const explicitAgentCallbackTime =
    geminiAnalysis?.disposition === 'agent_callback_requested'
      ? geminiAnalysis.explicitCallbackTime || payload.preferredCallbackTime
      : geminiAnalysis?.disposition === 'client_will_call_back'
        ? null
        : payload.preferredCallbackTime || null;

  let preservePending = false;
  if (geminiAnalysis?.disposition === 'client_will_call_back') {
    updates.followUpStatus = 'awaiting_client_callback';
    updates.status = 'awaiting_callback';
    preservePending = true;
  } else if (geminiAnalysis?.disposition === 'accidental_drop' || geminiAnalysis?.disposition === 'client_hung_up') {
    updates.followUpStatus = geminiAnalysis.recommendManualRedial
      ? 'manual_redial_recommended'
      : 'manual_review_required';
    preservePending = true;
    if (lead.status !== 'scheduled') {
      updates.status = geminiAnalysis.recommendManualRedial ? 'dropped_needs_review' : 'follow_up';
    }
  } else if (explicitAgentCallbackTime) {
    updates.preferredCallbackTime = explicitAgentCallbackTime;
    updates.followUpStatus = 'callback_requested';
    preservePending = true;
  }

  return { updates, preservePending, explicitAgentCallbackTime };
}

async function scheduleExplicitCallback(params: {
  lead: any;
  explicitTime: string;
  aiNote: string | null;
  existingContext: string;
  isLiveLead: boolean;
  updatedFirstName?: string;
}): Promise<boolean> {
  const { lead, explicitTime, aiNote, existingContext, isLiveLead, updatedFirstName } = params;
  try {
    const [parsed, creds] = await Promise.all([
      parseScheduleRequest(explicitTime, lead.phoneNumber),
      getActiveChatToCallCredentials(isLiveLead ? 'live' : 'smm'),
    ]);
    const scheduleToken = `cb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    // A pending invoice means the callback resumes billing (Sarah), whichever path scheduled it.
    const billingResume = await requestBillingResume(lead._id);
    const triggerSource = billingResume
      ? 'billing_callback'
      : isLiveLead
        ? 'post_call_busy_callback_live'
        : 'post_call_busy_callback';

    const preservedContext = buildLeadConversationContext({
      objectiveNote: `Scheduled callback requested by author for ${parsed.humanSummary}. ${aiNote || ''}`.trim(),
      existingContext,
      agentNotes: lead.agentNotes,
    });

    await Lead.updateOne(
      { _id: lead._id },
      {
        $set: {
          status: 'scheduled',
          callStatus: 'scheduled',
          lastCallOutcome: 'agent_callback_requested',
          preferredCallbackTime: parsed.scheduledIso || parsed.humanSummary,
          followUpNotes: parsed.humanSummary,
          callDelayMinutes: parsed.delayMinutes || undefined,
          activeScheduleToken: scheduleToken,
          context: preservedContext,
          followUpStatus: 'callback_requested',
        },
      }
    );

    await inngest.send({ name: 'calls/cancel-scheduled', data: { leadId: lead._id.toString() } }).catch(() => null);
    await recordFollowUpScheduled({
      leadId: lead._id.toString(),
      scheduleToken,
      scheduledFor: parsed.scheduledIso,
      delayMinutes: parsed.delayMinutes,
      requestedTimeText: parsed.humanSummary,
      triggerSource,
    });

    const fullName = `${updatedFirstName || lead.firstName || ''} ${lead.lastName || ''}`.trim() || 'Author';
    await Promise.all([
      inngest.send({
        name: 'calls/schedule-chat-followup',
        data: {
          leadId: lead._id.toString(),
          sessionId: `post_call_sched_${Date.now()}`,
          phoneNumber: lead.phoneNumber,
          fullName,
          scheduledFor: parsed.scheduledIso,
          delayMinutes: parsed.delayMinutes,
          scheduleToken,
          userRequestedTime: parsed.humanSummary,
          agentId: creds.agentId,
          agentPhoneNumberId: creds.agentPhoneNumberId,
          triggerSource,
        },
      }),
      createSystemNotification({
        type: 'call_scheduled',
        severity: 'info',
        title: `Callback Scheduled — ${updatedFirstName || lead.firstName || 'Author'}`,
        message: `Requested callback scheduled for ${parsed.humanSummary} (${lead.phoneNumber}).`,
        leadId: lead._id.toString(),
        scheduleToken,
        linkUrl: `/leads/${lead._id}`,
        metadata: { phoneNumber: lead.phoneNumber, scheduledFor: parsed.scheduledIso, timezone: parsed.resolvedTimezone },
        dedupeKey: `call_sched_${scheduleToken}`,
      }),
    ]);

    return true;
  } catch (err: any) {
    console.warn('⚠️ [PostCallWebhook] Could not auto-schedule explicit callback:', err.message);
    return false;
  }
}

/**
 * Finds or creates the Lead for a voice call, applies Gemini enrichments,
 * and schedules an explicit callback when requested by the author.
 */
export async function syncLeadFromPostCall(
  payload: NormalizedPostCallPayload,
  geminiAnalysis: PostCallIntelligenceResult | null
): Promise<LeadSyncResult> {
  const fields = resolveEffectiveLeadFields(payload, geminiAnalysis);
  const resolvedOutcome = geminiAnalysis?.disposition || payload.outcome;
  const lead = payload.last10
    ? await Lead.findOne({ phoneNumber: { $regex: formatDigitFlexiblePhoneRegex(payload.last10) } }).sort({ updatedAt: -1 })
    : null;

  if (!lead) {
    if (!payload.last10) {
      return { lead: null, preservePendingFollowUpState: false, postCallIsLiveLead: false, postCallScheduledExplicit: false, resolvedOutcome };
    }
    const created = await createInboundLead(payload, fields, geminiAnalysis);
    return {
      lead: created,
      preservePendingFollowUpState: false,
      postCallIsLiveLead: payload.isLiveInboundOrAgent,
      postCallScheduledExplicit: false,
      resolvedOutcome,
    };
  }

  const isLiveLead =
    Boolean(payload.dynamicVariables.session_id || payload.dynamicVariables.chat_session_id) ||
    payload.isLiveInboundOrAgent ||
    isWebsiteLiveLead({ lead });

  const { updates, preservePending, explicitAgentCallbackTime } = buildExistingLeadUpdates(
    lead,
    payload,
    fields,
    geminiAnalysis
  );
  await Lead.updateOne({ _id: lead._id }, { $set: updates });

  const shouldSchedule =
    Boolean(explicitAgentCallbackTime) &&
    geminiAnalysis?.disposition !== 'client_will_call_back' &&
    geminiAnalysis?.disposition !== 'not_interested' &&
    lead.status !== 'scheduled';

  let postCallScheduledExplicit = false;
  let preservePendingFollowUpState = preservePending;

  if (shouldSchedule && explicitAgentCallbackTime) {
    preservePendingFollowUpState = true;
    postCallScheduledExplicit = await scheduleExplicitCallback({
      lead,
      explicitTime: explicitAgentCallbackTime,
      aiNote: fields.aiIntelligenceNote,
      existingContext: updates.context || lead.context,
      isLiveLead,
      updatedFirstName: updates.firstName,
    });
  } else if (payload.finalStatus === 'completed' && payload.durationSecs > 15 && !payload.isVoicemailOrUnanswered) {
    await Lead.updateOne({ _id: lead._id }, { $set: { callAttempts: 0 } });
  }

  return {
    lead,
    preservePendingFollowUpState,
    postCallIsLiveLead: isLiveLead,
    postCallScheduledExplicit,
    resolvedOutcome: postCallScheduledExplicit ? 'agent_callback_requested' : resolvedOutcome,
  };
}
