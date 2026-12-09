import { inngest } from '@/inngest/client';
import LeadModel, { type FollowUpExecutionStatus } from '@/models/Lead';

export interface RecordFollowUpScheduledInput {
  leadId: string;
  scheduleToken: string;
  scheduledFor?: string;
  delayMinutes?: number;
  requestedTimeText?: string;
  triggerSource?: string;
  inngestEventId?: string;
}

/**
 * Records a newly scheduled call follow-up on the Lead's `followUpHistory` timeline
 * and marks any prior still-pending `'scheduled'` entry as `'rescheduled'`.
 */
export async function recordFollowUpScheduled(input: RecordFollowUpScheduledInput): Promise<void> {
  const now = new Date();
  await LeadModel.updateOne(
    { _id: input.leadId },
    {
      $set: {
        'followUpHistory.$[pending].status': 'rescheduled',
        'followUpHistory.$[pending].errorReason': 'Superseded by newer scheduled follow-up',
        'followUpHistory.$[pending].completedAt': now,
      },
    },
    { arrayFilters: [{ 'pending.status': 'scheduled' }] }
  ).catch(() => null);

  await LeadModel.updateOne(
    { _id: input.leadId },
    {
      $push: {
        followUpHistory: {
          $each: [
            {
              scheduleToken: input.scheduleToken,
              scheduledFor: input.scheduledFor,
              delayMinutes: input.delayMinutes,
              requestedTimeText: input.requestedTimeText,
              status: 'scheduled' as FollowUpExecutionStatus,
              triggerSource: input.triggerSource,
              inngestEventId: input.inngestEventId,
              scheduledAt: now,
            },
          ],
          $slice: -50,
        },
      },
    }
  );
}

export interface UpdateFollowUpHistoryInput {
  leadId: string;
  scheduleToken?: string;
  conversationId?: string;
  inngestRunId?: string;
  status: FollowUpExecutionStatus;
  callLogId?: string;
  durationSecs?: number;
  callOutcome?: string;
  outcomeSummary?: string;
  errorReason?: string;
  recordingUrl?: string;
  executedAt?: Date;
  completedAt?: Date;
}

/**
 * Updates the matching `followUpHistory` entry on a Lead by `scheduleToken`, `conversationId`,
 * or falls back to the latest active `'dialing'` or `'scheduled'` entry.
 */
export async function updateFollowUpHistoryEntry(input: UpdateFollowUpHistoryInput): Promise<void> {
  const lead: any = await LeadModel.findById(input.leadId)
    .select('followUpHistory activeScheduleToken')
    .lean();
  if (!lead) return;

  const history: any[] = Array.isArray(lead.followUpHistory) ? lead.followUpHistory : [];
  let targetIndex = -1;

  if (input.scheduleToken) {
    targetIndex = history.findLastIndex((h) => h.scheduleToken === input.scheduleToken);
  }
  if (targetIndex < 0 && input.conversationId) {
    targetIndex = history.findLastIndex((h) => h.conversationId === input.conversationId);
  }
  if (targetIndex < 0) {
    targetIndex = history.findLastIndex((h) => h.status === 'dialing' || h.status === 'scheduled');
  }

  if (targetIndex < 0) {
    // Only synthesize a follow-up history entry if a scheduleToken/activeScheduleToken was involved
    if (!input.scheduleToken && !lead.activeScheduleToken) return;
    await LeadModel.updateOne(
      { _id: input.leadId },
      {
        $push: {
          followUpHistory: {
            $each: [
              {
                scheduleToken: input.scheduleToken || lead.activeScheduleToken || `exec_${Date.now()}`,
                status: input.status,
                conversationId: input.conversationId,
                callLogId: input.callLogId,
                inngestRunId: input.inngestRunId,
                durationSecs: input.durationSecs,
                callOutcome: input.callOutcome,
                outcomeSummary: input.outcomeSummary,
                errorReason: input.errorReason,
                recordingUrl: input.recordingUrl,
                scheduledAt: input.executedAt || new Date(),
                executedAt: input.executedAt,
                completedAt: input.completedAt,
              },
            ],
            $slice: -50,
          },
        },
      }
    );
    return;
  }

  const prefix = `followUpHistory.${targetIndex}`;
  const setOps: Record<string, any> = {
    [`${prefix}.status`]: input.status,
  };
  if (input.inngestRunId) setOps[`${prefix}.inngestRunId`] = input.inngestRunId;
  if (input.callLogId) setOps[`${prefix}.callLogId`] = input.callLogId;
  if (input.conversationId) setOps[`${prefix}.conversationId`] = input.conversationId;
  if (input.durationSecs !== undefined) setOps[`${prefix}.durationSecs`] = input.durationSecs;
  if (input.callOutcome) setOps[`${prefix}.callOutcome`] = input.callOutcome;
  if (input.outcomeSummary) setOps[`${prefix}.outcomeSummary`] = input.outcomeSummary;
  if (input.errorReason) setOps[`${prefix}.errorReason`] = input.errorReason;
  if (input.recordingUrl) setOps[`${prefix}.recordingUrl`] = input.recordingUrl;
  if (input.executedAt) setOps[`${prefix}.executedAt`] = input.executedAt;
  if (input.completedAt) setOps[`${prefix}.completedAt`] = input.completedAt;

  await LeadModel.updateOne({ _id: input.leadId }, { $set: setOps });
}

/**
 * Cancels all still-pending `'scheduled'` follow-up entries on a Lead in MongoDB.
 */
export async function markPendingFollowUpsCancelled(leadId: string, reason: string): Promise<void> {
  const now = new Date();
  await LeadModel.updateOne(
    { _id: leadId },
    {
      $set: {
        'followUpHistory.$[pending].status': 'cancelled',
        'followUpHistory.$[pending].errorReason': reason,
        'followUpHistory.$[pending].completedAt': now,
      },
    },
    { arrayFilters: [{ 'pending.status': 'scheduled' }] }
  ).catch(() => null);
}

/**
 * Cancels any pending Inngest scheduled follow-up for a Lead and dispatches a fresh one cleanly.
 */
export async function dispatchInngestFollowUpSchedule(params: {
  leadId: string;
  sessionId?: string;
  phoneNumber: string;
  fullName: string;
  scheduledFor?: string;
  delayMinutes?: number;
  scheduleToken: string;
  userRequestedTime?: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  triggerSource?: string;
}): Promise<{ eventId?: string }> {
  try {
    await inngest.send({
      name: 'calls/cancel-scheduled',
      data: { leadId: params.leadId },
    });
  } catch (cancelErr: any) {
    console.warn('⚠️ [Inngest] Non-fatal cancel-scheduled error:', cancelErr?.message || cancelErr);
  }

  try {
    const res = await inngest.send({
      name: 'calls/schedule-chat-followup',
      data: {
        leadId: params.leadId,
        sessionId: params.sessionId || `sched_${Date.now()}`,
        phoneNumber: params.phoneNumber,
        fullName: params.fullName,
        scheduledFor: params.scheduledFor,
        delayMinutes: params.delayMinutes,
        scheduleToken: params.scheduleToken,
        userRequestedTime: params.userRequestedTime,
        agentId: params.agentId,
        agentPhoneNumberId: params.agentPhoneNumberId,
        triggerSource: params.triggerSource || 'chat_to_call_live_web',
      },
    });
    const eventId = res?.ids?.[0];
    if (eventId) {
      await LeadModel.updateOne(
        { _id: params.leadId, 'followUpHistory.scheduleToken': params.scheduleToken },
        { $set: { 'followUpHistory.$.inngestEventId': eventId } }
      ).catch(() => null);
    }
    return { eventId };
  } catch (err: any) {
    console.warn('⚠️ [Inngest] Failed to dispatch calls/schedule-chat-followup:', err?.message || err);
    return {};
  }
}

/**
 * Overdue safety transition (NO auto-dialing):
 * Marks newly scheduled follow-ups whose scheduled window passed by >10 minutes without firing
 * as `overdue_needs_review` (`callStatus: 'overdue'`) and cancels any stale Inngest sleep job,
 * so production never surprise-dials clients past their requested window.
 */
export async function markOverdueScheduledFollowUpsForReview(): Promise<{ flaggedForReview: number }> {
  const now = Date.now();
  const minOverdueCutoff = now - 10 * 60 * 1000;
  const maxAgeCutoff = new Date(now - 48 * 60 * 60 * 1000);

  const candidates: any[] = await LeadModel.find({
    callStatus: 'scheduled',
    status: { $ne: 'scheduled_human' },
    activeScheduleToken: { $exists: true, $nin: [null, ''] },
    followUpHistory: {
      $elemMatch: {
        status: 'scheduled',
        scheduledAt: { $gte: maxAgeCutoff },
      },
    },
  })
    .limit(50)
    .lean();

  let flaggedForReview = 0;
  for (const lead of candidates) {
    const pending = (lead.followUpHistory || []).find(
      (h: any) => h.status === 'scheduled' && h.scheduleToken === lead.activeScheduleToken
    );
    if (!pending?.scheduledFor) continue;

    const targetMs = new Date(pending.scheduledFor).getTime();
    if (Number.isNaN(targetMs) || targetMs > minOverdueCutoff) continue;

    try {
      await inngest.send({
        name: 'calls/cancel-scheduled',
        data: { leadId: String(lead._id) },
      });
    } catch {}

    await updateFollowUpHistoryEntry({
      leadId: String(lead._id),
      scheduleToken: lead.activeScheduleToken,
      status: 'skipped',
      errorReason: 'Missed scheduled window (>10m overdue) — flagged for human review (auto-dial disabled)',
      outcomeSummary: 'Overdue follow-up moved to CRM review instead of auto-dialing late.',
      completedAt: new Date(),
    });

    await LeadModel.updateOne(
      { _id: lead._id },
      {
        $set: {
          callStatus: 'overdue',
          followUpStatus: 'overdue_needs_review',
        },
        $unset: { activeScheduleToken: '' },
      }
    );
    flaggedForReview++;
  }

  return { flaggedForReview };
}

/**
 * Completes any active/pending follow-up on a Lead when a team member manually initiates a call
 * from the Leads page, Follow-up Center, or Live Chat CRM Hub.
 */
export async function completePendingFollowUpOnManualCall(params: {
  leadId: string;
  conversationId?: string;
  callLogId?: string;
  triggerSource?: string;
  summary?: string;
}): Promise<void> {
  const now = new Date();
  const lead: any = await LeadModel.findById(params.leadId)
    .select(
      'callStatus followUpStatus preferredCallbackTime activeScheduleToken callDelayMinutes followUpNotes followUpHistory'
    )
    .lean();
  if (!lead) return;

  const hasPendingFollowUp =
    ['scheduled', 'overdue', 'voicemail_retry', 'human_scheduled'].includes(lead.callStatus) ||
    [
      'scheduled',
      'callback_requested',
      'overdue_needs_review',
      'manual_redial_recommended',
      'manual_review_required',
      'awaiting_client_callback',
      'voicemail_retry',
    ].includes(lead.followUpStatus || '') ||
    Boolean(lead.preferredCallbackTime) ||
    Boolean(lead.activeScheduleToken);

  if (!hasPendingFollowUp) return;

  // Cancel any sleeping Inngest timer so it never double-dials after manual call
  try {
    await inngest.send({
      name: 'calls/cancel-scheduled',
      data: { leadId: params.leadId },
    });
  } catch {}

  const history: any[] = Array.isArray(lead.followUpHistory) ? lead.followUpHistory : [];
  const pendingIdx = history.findLastIndex(
    (h) => h.status === 'scheduled' || h.scheduleToken === lead.activeScheduleToken
  );

  const manualSummary =
    params.summary ||
    `Manually called from CRM (${params.triggerSource || 'lead_page'}) — follow-up marked completed.`;

  if (pendingIdx >= 0) {
    const prefix = `followUpHistory.${pendingIdx}`;
    await LeadModel.updateOne(
      { _id: params.leadId },
      {
        $set: {
          [`${prefix}.status`]: 'completed',
          [`${prefix}.triggerSource`]: params.triggerSource || 'manual_lead_call',
          ...(params.conversationId ? { [`${prefix}.conversationId`]: params.conversationId } : {}),
          ...(params.callLogId ? { [`${prefix}.callLogId`]: params.callLogId } : {}),
          [`${prefix}.outcomeSummary`]: manualSummary,
          [`${prefix}.executedAt`]: now,
          [`${prefix}.completedAt`]: now,
        },
      }
    );
  } else {
    await LeadModel.updateOne(
      { _id: params.leadId },
      {
        $push: {
          followUpHistory: {
            $each: [
              {
                scheduleToken: lead.activeScheduleToken || `manual_${Date.now()}`,
                scheduledFor: lead.preferredCallbackTime || undefined,
                delayMinutes: lead.callDelayMinutes || undefined,
                requestedTimeText: lead.followUpNotes || lead.preferredCallbackTime || 'Scheduled follow-up',
                status: 'completed',
                triggerSource: params.triggerSource || 'manual_lead_call',
                conversationId: params.conversationId,
                callLogId: params.callLogId,
                outcomeSummary: manualSummary,
                scheduledAt: now,
                executedAt: now,
                completedAt: now,
              },
            ],
            $slice: -50,
          },
        },
      }
    );
  }

  await LeadModel.updateOne(
    { _id: params.leadId },
    {
      $set: {
        followUpStatus: 'completed',
      },
      $unset: {
        preferredCallbackTime: '',
        callDelayMinutes: '',
        activeScheduleToken: '',
      },
    }
  );
}
