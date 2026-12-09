import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import { triggerManualCall } from '@/actions/lead.actions';
import { inngest } from '@/inngest/client';
import { parseScheduleRequest } from '@/lib/dateParser';
import { formatDateInTimezone, zonedLocalDateTimeToUtcIso } from '@/lib/callScheduleHelper';
import {
  dispatchInngestFollowUpSchedule,
  markPendingFollowUpsCancelled,
  recordFollowUpScheduled,
} from '@/lib/followUpHistory';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { getFollowUpSettings, updateFollowUpSettings } from '@/lib/followUp/config';
import { type ActionResult, fail, getAuthorName, ok } from '@/lib/shared';
import { brandCallBlockReason } from '@/lib/chatToCall/brandCallGuard';

export interface FollowUpSettingsPatch {
  mode?: 'dry_run' | 'draft';
  messengerEnabled?: boolean;
  instagramEnabled?: boolean;
  /** Track whether authors have opened our messages (needs the Meta read-event webhooks). */
  trackSeen?: boolean;
  /** Auto-send high-confidence drafts in the last hour if not reviewed. */
  lastHourAutoSendEnabled?: boolean;
  seenAfterHours?: number;
  unseenAfterHours?: number;
}

/**
 * Triggers an immediate outbound voice call for a scheduled follow-up lead.
 */
export async function triggerScheduledCallNow(
  leadId: string
): Promise<ActionResult<{ conversationId?: string }>> {
  try {
    const blocked = await brandCallBlockReason(undefined, leadId);
    if (blocked) return fail(blocked);
    const res = await triggerManualCall(leadId);
    if (!res.success) {
      return fail(res.error || 'Failed to trigger manual voice call.');
    }
    return ok({ conversationId: res.conversationId });
  } catch (error: unknown) {
    console.error('Error triggering scheduled call:', error);
    return fail(error, 'Failed to trigger call.');
  }
}

/**
 * Reschedules a lead's callback slot, records follow-up history, and dispatches
 * the Inngest scheduled follow-up job.
 */
export async function rescheduleLeadCall(
  leadId: string,
  preferredCallbackTime: string,
  notes?: string,
  timezone: string = 'EST'
): Promise<ActionResult> {
  try {
    await connectDB();
    // Lead-only brands (Studio) are called back by a person: never queue an AI call for them.
    const blocked = await brandCallBlockReason(undefined, leadId);
    if (blocked) return fail(blocked);
    const lead: any = await LeadModel.findById(leadId)
      .select('_id firstName lastName phoneNumber leadSource')
      .lean();
    if (!lead) return fail('Lead not found.');

    const selectedTz = (timezone || 'EST').trim().toUpperCase();
    const zonedIso = zonedLocalDateTimeToUtcIso(preferredCallbackTime, selectedTz);

    let scheduledIso: string;
    let resolvedTimezone = selectedTz;
    let delayMinutes: number | undefined;
    let humanSummary: string;

    if (zonedIso) {
      scheduledIso = zonedIso;
      humanSummary = formatDateInTimezone(new Date(zonedIso), selectedTz);
    } else {
      const parsed = await parseScheduleRequest(preferredCallbackTime, lead.phoneNumber, selectedTz);
      scheduledIso = parsed.scheduledIso || new Date(Date.now() + 60 * 60 * 1000).toISOString();
      resolvedTimezone = parsed.resolvedTimezone || selectedTz;
      delayMinutes = parsed.isRelative && parsed.delayMinutes ? parsed.delayMinutes : undefined;
      humanSummary = parsed.humanSummary || preferredCallbackTime;
    }

    const scheduleToken = `resched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const update: Record<string, unknown> = {
      preferredCallbackTime: scheduledIso,
      preferredTimezone: resolvedTimezone,
      activeScheduleToken: scheduleToken,
      status: 'scheduled',
      callStatus: 'scheduled',
      followUpStatus: 'scheduled',
      callErrorReason: null,
      followUpNotes:
        notes !== undefined && notes.trim() !== ''
          ? notes.trim()
          : `Rescheduled for ${humanSummary}`,
    };
    if (delayMinutes !== undefined) {
      update.callDelayMinutes = delayMinutes;
    }

    await LeadModel.updateOne(
      { _id: leadId },
      {
        $set: update,
        ...(delayMinutes === undefined ? { $unset: { callDelayMinutes: '' } } : {}),
      }
    );

    const isLive = Boolean(lead.leadSource && /live chat|ppc|website/i.test(lead.leadSource));

    // Record history and resolve voice credentials concurrently
    const [, { agentId, agentPhoneNumberId }] = await Promise.all([
      recordFollowUpScheduled({
        leadId,
        scheduleToken,
        scheduledFor: scheduledIso,
        delayMinutes,
        requestedTimeText: humanSummary,
        triggerSource: 'crm_manual_reschedule',
      }),
      getActiveChatToCallCredentials(isLive ? 'live' : 'smm'),
    ]);

    await dispatchInngestFollowUpSchedule({
      leadId,
      sessionId: `resched_${Date.now()}`,
      phoneNumber: lead.phoneNumber,
      fullName: getAuthorName(lead),
      scheduledFor: scheduledIso,
      delayMinutes,
      scheduleToken,
      userRequestedTime: humanSummary,
      agentId,
      agentPhoneNumberId,
      triggerSource: 'crm_manual_reschedule',
    });

    return ok();
  } catch (error: unknown) {
    console.error('Error rescheduling call:', error);
    return fail(error, 'Failed to reschedule call.');
  }
}

/**
 * Cancels a lead's scheduled callback in MongoDB and dispatches the Inngest cancel event in parallel.
 */
export async function cancelScheduledLeadCall(
  leadId: string,
  reason?: string
): Promise<ActionResult> {
  try {
    await connectDB();
    const cancelReason =
      reason && reason.trim() !== ''
        ? reason.trim()
        : 'Cancelled by team on follow-ups dashboard';

    await LeadModel.updateOne(
      { _id: leadId },
      {
        $set: {
          callStatus: 'cancelled',
          followUpStatus: 'cancelled',
          followUpNotes: cancelReason,
        },
        $unset: { preferredCallbackTime: '', activeScheduleToken: '', callDelayMinutes: '' },
      }
    );

    await Promise.all([
      markPendingFollowUpsCancelled(leadId, cancelReason),
      inngest.send({ name: 'calls/cancel-scheduled', data: { leadId } }).catch(() => null),
    ]);

    return ok();
  } catch (error: unknown) {
    console.error('Error cancelling scheduled call:', error);
    return fail(error, 'Failed to cancel call.');
  }
}

/**
 * Validates and persists follow-up settings in a single atomic DB write
 * (including readReceiptsSince when trackSeen is toggled).
 */
export async function saveFollowUpSettings(patch: FollowUpSettingsPatch): Promise<ActionResult> {
  const clean: {
    mode?: 'dry_run' | 'draft';
    messengerEnabled?: boolean;
    instagramEnabled?: boolean;
    lastHourAutoSendEnabled?: boolean;
    seenAfterHours?: number;
    unseenAfterHours?: number;
    readReceiptsSince?: Date | null;
  } = {};

  if (patch.mode !== undefined) {
    if (patch.mode !== 'dry_run' && patch.mode !== 'draft') {
      return fail('Mode must be "dry_run" or "draft".');
    }
    clean.mode = patch.mode;
  }
  if (typeof patch.messengerEnabled === 'boolean') clean.messengerEnabled = patch.messengerEnabled;
  if (typeof patch.instagramEnabled === 'boolean') clean.instagramEnabled = patch.instagramEnabled;
  if (typeof patch.lastHourAutoSendEnabled === 'boolean') {
    clean.lastHourAutoSendEnabled = patch.lastHourAutoSendEnabled;
  }
  if (typeof patch.seenAfterHours === 'number' && patch.seenAfterHours > 0) {
    clean.seenAfterHours = patch.seenAfterHours;
  }
  if (typeof patch.unseenAfterHours === 'number' && patch.unseenAfterHours > 0) {
    clean.unseenAfterHours = patch.unseenAfterHours;
  }

  try {
    if (typeof patch.trackSeen === 'boolean') {
      if (patch.trackSeen) {
        const current = await getFollowUpSettings();
        if (!current.readReceiptsSince) clean.readReceiptsSince = new Date();
      } else {
        clean.readReceiptsSince = null;
      }
    }

    await updateFollowUpSettings(clean);
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to save settings.');
  }
}

