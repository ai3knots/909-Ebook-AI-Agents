import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import ChatLogModel from '@/models/ChatLog';
import { inngest } from '@/inngest/client';
import { getTimezoneFromPhone } from '@/lib/dateParser';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { recordFollowUpScheduled } from '@/lib/followUpHistory';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { createSystemNotification } from '@/lib/notifications';
import { handOffIfBotIsDone } from '@/services/handoff/salesHandoff.service';

export const MAX_AUTO_CALL_RETRIES = 5;
const RETRY_DELAY_HOURS = 3;
const ALLOWED_START_HOUR = 8; // 8:00 AM local
const ALLOWED_END_HOUR = 20; // 8:00 PM local (exclusive upper bound: 08:00..19:59)

const TZ_ALIAS_TO_IANA: Record<string, string> = {
  EST: 'America/New_York',
  EDT: 'America/New_York',
  ET: 'America/New_York',
  EASTERN: 'America/New_York',
  CST: 'America/Chicago',
  CDT: 'America/Chicago',
  CT: 'America/Chicago',
  CENTRAL: 'America/Chicago',
  MST: 'America/Denver',
  MDT: 'America/Denver',
  MT: 'America/Denver',
  MOUNTAIN: 'America/Denver',
  PST: 'America/Los_Angeles',
  PDT: 'America/Los_Angeles',
  PT: 'America/Los_Angeles',
  PACIFIC: 'America/Los_Angeles',
  PKT: 'Asia/Karachi',
  'GMT+5': 'Asia/Karachi',
  IST: 'Asia/Kolkata',
  'GMT+5:30': 'Asia/Kolkata',
  GMT: 'Europe/London',
  BST: 'Europe/London',
  GST: 'Asia/Dubai',
  'GMT+4': 'Asia/Dubai',
  UTC: 'UTC',
};

const COUNTRY_CODE_TO_IANA: Record<string, string> = {
  PK: 'Asia/Karachi',
  GB: 'Europe/London',
  UK: 'Europe/London',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  IN: 'Asia/Kolkata',
  AU: 'Australia/Sydney',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  CA: 'America/Toronto',
};

function isValidIanaTimeZone(tz: string): boolean {
  if (!tz || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the author's IANA timezone from explicit lead preference, chat country metadata,
 * international phone prefix, or North American area code.
 */
export function resolveUserIanaTimezone(params: {
  preferredTimezone?: string;
  phoneNumber?: string;
  countryCode?: string;
}): string {
  const pref = (params.preferredTimezone || '').trim();
  if (pref) {
    const upper = pref.toUpperCase();
    if (TZ_ALIAS_TO_IANA[upper]) return TZ_ALIAS_TO_IANA[upper];
    if (isValidIanaTimeZone(pref)) return pref;
  }

  const countryUpper = (params.countryCode || '').trim().toUpperCase();
  if (countryUpper && countryUpper !== 'US' && COUNTRY_CODE_TO_IANA[countryUpper]) {
    return COUNTRY_CODE_TO_IANA[countryUpper];
  }

  const digits = (params.phoneNumber || '').replace(/\D/g, '');
  if (digits.startsWith('92') && digits.length >= 11) return 'Asia/Karachi';
  if (digits.startsWith('44') && digits.length >= 11) return 'Europe/London';
  if (digits.startsWith('971') && digits.length >= 11) return 'Asia/Dubai';
  if (digits.startsWith('91') && digits.length >= 11) return 'Asia/Kolkata';
  if (digits.startsWith('61') && digits.length >= 10) return 'Australia/Sydney';

  const areaTz = getTimezoneFromPhone(params.phoneNumber);
  return isValidIanaTimeZone(areaTz) ? areaTz : 'America/New_York';
}

export interface ZonedLocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function getLocalPartsInTimezone(date: Date, timeZone: string): ZonedLocalParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const lookup: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      lookup[p.type] = parseInt(p.value, 10);
    }
  }

  return {
    year: lookup.year,
    month: lookup.month,
    day: lookup.day,
    hour: (lookup.hour || 0) % 24,
    minute: lookup.minute || 0,
    second: lookup.second || 0,
  };
}

/**
 * True when `now` falls inside the allowed 8:00 AM – 8:00 PM local calling window.
 */
export function isWithinLocalCallingHours(now: Date, timeZone: string): boolean {
  const tz = isValidIanaTimeZone(timeZone) ? timeZone : 'America/New_York';
  const { hour } = getLocalPartsInTimezone(now, tz);
  return hour >= ALLOWED_START_HOUR && hour < ALLOWED_END_HOUR;
}

/**
 * Converts a local calendar wall-clock timestamp in `timeZone` into an exact UTC Date (DST-safe).
 */
export function zonedWallTimeToUtc(parts: ZonedLocalParts, timeZone: string): Date {
  const targetMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second || 0
  );

  const p1 = getLocalPartsInTimezone(new Date(targetMs), timeZone);
  const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, p1.second);
  let correctedMs = targetMs + (targetMs - asUtc1);

  const p2 = getLocalPartsInTimezone(new Date(correctedMs), timeZone);
  const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, p2.second);
  correctedMs += targetMs - asUtc2;

  return new Date(correctedMs);
}

export interface RetryWindowResult {
  scheduledAt: Date;
  ianaTimezone: string;
  tzAbbrev: string;
  localHour: number;
  localMinute: number;
  adjustedToMorningWindow: boolean;
  delayMinutes: number;
  humanSummary: string;
}

/**
 * Adds 3 hours to `now` and enforces the user's allowed 8:00 AM – 8:00 PM local calling window.
 * If +3h lands before 8:00 AM, snaps to 8:00 AM the same local day.
 * If +3h lands at/after 8:00 PM, snaps to 8:00 AM the next local day.
 */
export function computeThreeHourRetrySlot(
  now: Date,
  ianaTimezone: string
): RetryWindowResult {
  const tz = isValidIanaTimeZone(ianaTimezone) ? ianaTimezone : 'America/New_York';
  const candidate = new Date(now.getTime() + RETRY_DELAY_HOURS * 60 * 60 * 1000);
  const candLocal = getLocalPartsInTimezone(candidate, tz);

  let scheduledAt = candidate;
  let adjustedToMorningWindow = false;

  if (candLocal.hour < ALLOWED_START_HOUR) {
    scheduledAt = zonedWallTimeToUtc(
      {
        year: candLocal.year,
        month: candLocal.month,
        day: candLocal.day,
        hour: ALLOWED_START_HOUR,
        minute: 0,
        second: 0,
      },
      tz
    );
    adjustedToMorningWindow = true;
  } else if (candLocal.hour >= ALLOWED_END_HOUR) {
    const nextCalendarDay = new Date(Date.UTC(candLocal.year, candLocal.month - 1, candLocal.day + 1));
    scheduledAt = zonedWallTimeToUtc(
      {
        year: nextCalendarDay.getUTCFullYear(),
        month: nextCalendarDay.getUTCMonth() + 1,
        day: nextCalendarDay.getUTCDate(),
        hour: ALLOWED_START_HOUR,
        minute: 0,
        second: 0,
      },
      tz
    );
    adjustedToMorningWindow = true;
  }

  const finalLocal = getLocalPartsInTimezone(scheduledAt, tz);
  const nowLocal = getLocalPartsInTimezone(now, tz);
  const tzAbbrev =
    new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
      .formatToParts(scheduledAt)
      .find((p) => p.type === 'timeZoneName')?.value || tz;

  const isSameDay =
    nowLocal.year === finalLocal.year &&
    nowLocal.month === finalLocal.month &&
    nowLocal.day === finalLocal.day;

  const tomorrowCal = new Date(Date.UTC(nowLocal.year, nowLocal.month - 1, nowLocal.day + 1));
  const isTomorrow =
    tomorrowCal.getUTCFullYear() === finalLocal.year &&
    tomorrowCal.getUTCMonth() + 1 === finalLocal.month &&
    tomorrowCal.getUTCDate() === finalLocal.day;

  const hour12 = finalLocal.hour % 12 || 12;
  const ampm = finalLocal.hour >= 12 ? 'PM' : 'AM';
  const minPad = String(finalLocal.minute).padStart(2, '0');
  const dayLabel = isSameDay
    ? 'Today'
    : isTomorrow
      ? 'Tomorrow'
      : scheduledAt.toLocaleDateString('en-US', {
          timeZone: tz,
          month: 'short',
          day: 'numeric',
        });

  const delayMinutes = Math.max(1, Math.round((scheduledAt.getTime() - now.getTime()) / 60000));

  return {
    scheduledAt,
    ianaTimezone: tz,
    tzAbbrev,
    localHour: finalLocal.hour,
    localMinute: finalLocal.minute,
    adjustedToMorningWindow,
    delayMinutes,
    humanSummary: `${dayLabel} at ${hour12}:${minPad} ${ampm} (${tzAbbrev})`,
  };
}

/**
 * Automatically schedules a follow-up voice call 3 hours later (respecting 8:00 AM–8:00 PM
 * in the user's timezone) whenever a call fails for any reason, capped at `MAX_AUTO_CALL_RETRIES`.
 */
export async function scheduleFailedCallAutoRetry(params: {
  leadId: string;
  callLogId?: string;
  failureReason?: string;
  isLiveChannel?: boolean;
  triggerSource?: string;
  nowOverride?: Date;
  skipInngestDispatch?: boolean;
}): Promise<{
  scheduled: boolean;
  maxRetriesReached?: boolean;
  reason?: string;
  scheduledFor?: string;
  humanSummary?: string;
  attemptNumber?: number;
}> {
  try {
    await connectDB();

    const [lead, callLog] = await Promise.all([
      LeadModel.findById(params.leadId),
      params.callLogId ? CallLogModel.findById(params.callLogId).lean() : Promise.resolve(null),
    ]);

    if (!lead) {
      return { scheduled: false, reason: 'lead_not_found' };
    }

    const authorName = `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || 'Author';
    const cleanPhone = String(lead.phoneNumber || '').trim();
    if (!cleanPhone || cleanPhone === 'pending_phone' || cleanPhone.replace(/\D/g, '').length < 10) {
      return { scheduled: false, reason: 'invalid_phone' };
    }

    if (callLog?.autoRetryScheduled) {
      return {
        scheduled: false,
        reason: 'already_scheduled_for_call_log',
        scheduledFor: callLog.autoRetryScheduledFor,
      };
    }

    if (String((lead as any).leadStanding || 'open').toLowerCase() === 'dead') {
      return { scheduled: false, reason: 'lead_dead' };
    }

    // 3 × SIP 603 or 5 unconnected calls in a row: the bot is done, a salesperson takes over.
    const handoff = await handOffIfBotIsDone(lead, {
      callLogId: params.callLogId,
      failureText: params.failureReason,
    });
    if (handoff) {
      return { scheduled: false, maxRetriesReached: true, reason: `handed_to_sales:${handoff}` };
    }

    if (Boolean((lead as any).stayOpenApprovalRequired)) {
      return { scheduled: false, maxRetriesReached: true, reason: 'stay_open_approval_required' };
    }

    if (
      String(lead.status || '').toLowerCase() === 'not_interested' ||
      String(lead.lastCallOutcome || '').toLowerCase() === 'not_interested'
    ) {
      return { scheduled: false, reason: 'not_interested' };
    }

    // Never overwrite an explicit author-requested callback time
    if (
      lead.followUpStatus === 'callback_requested' &&
      lead.preferredCallbackTime &&
      lead.activeScheduleToken &&
      !String(lead.activeScheduleToken).startsWith('retry3h_')
    ) {
      return { scheduled: false, reason: 'explicit_callback_already_scheduled' };
    }

    // Count actual failed attempts since last stay-open approval (if any)
    const approvalCutoff = (lead as any).stayOpenApprovedAt
      ? new Date((lead as any).stayOpenApprovedAt)
      : null;
    const failedFilter: Record<string, any> = {
      leadId: lead._id,
      callStatus: 'failed',
      ...(approvalCutoff ? { createdAt: { $gt: approvalCutoff } } : {}),
    };
    const [failedLogsCount, hasConnectedCall] = await Promise.all([
      CallLogModel.countDocuments(failedFilter),
      CallLogModel.exists({
        leadId: lead._id,
        callStatus: 'completed',
        callDurationSecs: { $gt: 15 },
      }),
    ]);

    const nextAttempt = Math.max(Number(lead.callAttempts || 0) + 1, failedLogsCount);

    if (nextAttempt >= MAX_AUTO_CALL_RETRIES && !hasConnectedCall) {
      const approvalReason = `Reached ${nextAttempt} failed call attempts without connecting (${params.failureReason || 'unreachable'}). Approval required to keep lead Open or mark Dead.`;
      await LeadModel.updateOne(
        { _id: lead._id },
        {
          $set: {
            callAttempts: nextAttempt,
            followUpStatus: 'needs_stay_open_approval',
            stayOpenApprovalRequired: true,
            stayOpenApprovalReason: approvalReason,
          },
          $unset: { activeScheduleToken: '' },
        }
      );

      await createSystemNotification({
        type: 'call_failed',
        severity: 'error',
        title: `Approval Required (${nextAttempt} Failed Calls) — ${authorName}`,
        message: `${cleanPhone} failed ${nextAttempt} times without connecting (${params.failureReason || 'unreachable'}). Open the lead to approve staying Open or mark Dead.`,
        leadId: String(lead._id),
        callLogId: params.callLogId,
        linkUrl: `/leads/${lead._id}`,
        metadata: {
          phoneNumber: cleanPhone,
          attempts: nextAttempt,
          failureReason: params.failureReason,
          stayOpenApprovalRequired: true,
        },
        dedupeKey: params.callLogId ? `max_retry_${params.callLogId}` : undefined,
      });

      return { scheduled: false, maxRetriesReached: true, reason: 'stay_open_approval_required' };
    }

    if (nextAttempt > MAX_AUTO_CALL_RETRIES) {
      await LeadModel.updateOne(
        { _id: lead._id },
        {
          $set: {
            callAttempts: Number(lead.callAttempts || 0),
            followUpStatus: 'manual_review_required',
          },
        }
      );
      return { scheduled: false, maxRetriesReached: true, reason: 'max_retries_reached' };
    }

    const latestChat = (await ChatLogModel.findOne({
      $or: [
        { leadId: lead._id },
        ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : []),
      ],
    })
      .sort({ updatedAt: -1 })
      .lean()) as any;

    const userIanaTz = resolveUserIanaTimezone({
      preferredTimezone: lead.preferredTimezone,
      phoneNumber: cleanPhone,
      countryCode: latestChat?.countryCode,
    });

    const effectiveNow =
      params.nowOverride && !Number.isNaN(params.nowOverride.getTime())
        ? params.nowOverride
        : new Date();
    const slot = computeThreeHourRetrySlot(effectiveNow, userIanaTz);
    const scheduleToken = `retry3h_${effectiveNow.getTime()}_${Math.random().toString(36).substring(2, 7)}`;

    // Atomic concurrency lock: prevents simultaneous webhook + polling calls from double-scheduling the same CallLog
    if (params.callLogId) {
      const claimed = await CallLogModel.findOneAndUpdate(
        { _id: params.callLogId, autoRetryScheduled: { $ne: true } },
        {
          $set: {
            autoRetryScheduled: true,
            autoRetryToken: scheduleToken,
            autoRetryScheduledFor: slot.scheduledAt.toISOString(),
          },
        },
        { returnDocument: 'after' }
      ).lean();

      if (!claimed) {
        const existing = await CallLogModel.findById(params.callLogId)
          .select('autoRetryScheduledFor')
          .lean();
        return {
          scheduled: false,
          reason: 'already_scheduled_for_call_log',
          scheduledFor: existing?.autoRetryScheduledFor,
        };
      }
    }

    const isLive =
      typeof params.isLiveChannel === 'boolean'
        ? params.isLiveChannel
        : Boolean(
            latestChat?.platform === 'web' ||
              latestChat?.chatType === 'Live' ||
              (lead.leadSource && /live chat|ppc|website|signup/i.test(lead.leadSource))
          );

    const activeCreds = await getActiveChatToCallCredentials(isLive ? 'live' : 'smm');
    const retryNote = `Auto-retry #${nextAttempt}/${MAX_AUTO_CALL_RETRIES} scheduled for ${slot.humanSummary} after call failure (${params.failureReason || 'unreachable'})`;

    const updatedContext = buildLeadConversationContext({
      objectiveNote: retryNote,
      existingContext: lead.context,
      agentNotes: (lead as any).agentNotes,
    });

    await LeadModel.updateOne(
      { _id: lead._id },
      {
        $set: {
          callAttempts: nextAttempt,
          status: 'scheduled',
          callStatus: 'scheduled',
          followUpStatus: 'auto_retry_scheduled',
          activeScheduleToken: scheduleToken,
          preferredCallbackTime: slot.scheduledAt.toISOString(),
          preferredTimezone: slot.tzAbbrev,
          callDelayMinutes: slot.delayMinutes,
          followUpNotes: retryNote,
          context: updatedContext,
        },
      }
    );

    let inngestEventId: string | undefined;
    if (!params.skipInngestDispatch) {
      await inngest
        .send({
          name: 'calls/cancel-scheduled',
          data: { leadId: String(lead._id) },
        })
        .catch(() => null);

      const eventSend = await inngest
        .send({
          name: 'calls/schedule-chat-followup',
          data: {
            leadId: String(lead._id),
            sessionId: latestChat?.senderPsid || lead.senderPsid || `retry_${lead._id}_${Date.now()}`,
            phoneNumber: cleanPhone,
            fullName: authorName,
            scheduledFor: slot.scheduledAt.toISOString(),
            delayMinutes: slot.delayMinutes,
            scheduleToken,
            userRequestedTime: slot.humanSummary,
            agentId: activeCreds.agentId,
            agentPhoneNumberId: activeCreds.agentPhoneNumberId,
            triggerSource: params.triggerSource || 'failed_call_3h_retry',
          },
        })
        .catch(() => null);

      inngestEventId = Array.isArray((eventSend as any)?.ids)
        ? (eventSend as any).ids[0]
        : undefined;
    }

    await recordFollowUpScheduled({
      leadId: String(lead._id),
      scheduleToken,
      scheduledFor: slot.scheduledAt.toISOString(),
      delayMinutes: slot.delayMinutes,
      requestedTimeText: slot.humanSummary,
      triggerSource: params.triggerSource || 'failed_call_3h_retry',
      inngestEventId,
    }).catch(() => null);

    await createSystemNotification({
      type: 'call_retry_scheduled',
      severity: 'warning',
      title: `Call Auto-Scheduled (+3h) — ${authorName}`,
      message: `Previous call to ${cleanPhone} failed (${params.failureReason || 'unreachable'}). Attempt #${nextAttempt} scheduled for ${slot.humanSummary}${slot.adjustedToMorningWindow ? ' (adjusted to 8 AM–8 PM window)' : ''}.`,
      leadId: String(lead._id),
      callLogId: params.callLogId,
      chatId: latestChat?._id ? String(latestChat._id) : undefined,
      scheduleToken,
      linkUrl: `/leads/${lead._id}`,
      metadata: {
        phoneNumber: cleanPhone,
        attemptNumber: nextAttempt,
        scheduledFor: slot.scheduledAt.toISOString(),
        humanSummary: slot.humanSummary,
        ianaTimezone: slot.ianaTimezone,
        adjustedToMorningWindow: slot.adjustedToMorningWindow,
        failureReason: params.failureReason,
      },
      dedupeKey: params.callLogId ? `retry_sched_${params.callLogId}` : `retry_sched_${scheduleToken}`,
    });

    console.log(
      `⏰ [AutoRetryScheduler] Lead ${lead._id} (${cleanPhone}) retry #${nextAttempt} queued for ${slot.humanSummary} [${slot.scheduledAt.toISOString()}]`
    );

    return {
      scheduled: true,
      scheduledFor: slot.scheduledAt.toISOString(),
      humanSummary: slot.humanSummary,
      attemptNumber: nextAttempt,
    };
  } catch (err: any) {
    console.error('❌ [AutoRetryScheduler] Failed to schedule 3h retry:', err?.message || err);
    return { scheduled: false, reason: err?.message || 'scheduler_error' };
  }
}

