import { LeadEmailScenario } from '@/models/Lead';
import { formatCallbackDisplay } from '@/lib/callScheduleHelper';

export interface LeadCallAndReachabilityState {
  isCallScheduled: boolean;
  isScheduledCallPast: boolean;
  callScheduledState: 'scheduled' | 'not_scheduled';
  scheduledTimeText?: string;
  pastScheduledTimeText?: string;
  isUnreachablePhone: boolean;
  detectedScenario: LeadEmailScenario;
  reachabilityReason?: string;
}

const UNREACHABLE_OUTCOMES = new Set([
  'voicemail',
  'voicemail_or_unanswered',
  'no_answer',
  'accidental_drop',
  'busy',
  'busy_hangup',
  'failed',
]);

const UNREACHABLE_PATTERN =
  /(?:straight to voicemail|went to voicemail|spam protect|hasn't wrung|didn't ring|not ringing|unable to reach|couldn't reach|line got cut off|disconnected abruptly)/i;

/**
 * Inspects a lead, its latest CallLog, and latest ChatLog to determine whether
 * a call is currently scheduled (in the future) and whether the author was unreachable by phone.
 */
export function inspectLeadCallAndReachabilityState(
  lead: any,
  latestCall?: any,
  latestChat?: any
): LeadCallAndReachabilityState {
  const callStatusLower = String(lead?.callStatus || '').toLowerCase();
  const followUpStatusLower = String(lead?.followUpStatus || '').toLowerCase();

  const hasRawScheduleFlag = Boolean(
    (lead?.preferredCallbackTime && String(lead.preferredCallbackTime).trim() !== '') ||
      callStatusLower === 'scheduled' ||
      ['scheduled', 'callback_requested', 'auto_retry_scheduled'].includes(followUpStatusLower)
  );

  let scheduledTimeText: string | undefined;
  let pastScheduledTimeText: string | undefined;
  let isScheduledCallPast = false;

  if (lead?.preferredCallbackTime && String(lead.preferredCallbackTime).trim() !== '') {
    const formatted = formatCallbackDisplay({
      preferredCallbackTime: lead.preferredCallbackTime,
      preferredTimezone: lead.preferredTimezone,
      context: lead.context,
      phoneNumber: lead.phoneNumber,
      updatedAt: lead.updatedAt ? new Date(lead.updatedAt).toISOString() : undefined,
      callDelayMinutes: lead.callDelayMinutes,
    });
    const displayText = formatted.combinedText || lead.preferredCallbackTime;

    let scheduledAtIsPast = false;
    if (lead?.scheduledCallAt) {
      const schedDate = new Date(lead.scheduledCallAt);
      if (!Number.isNaN(schedDate.getTime()) && schedDate.getTime() < Date.now() - 5 * 60 * 1000) {
        scheduledAtIsPast = true;
      }
    }

    if (formatted.isPast || scheduledAtIsPast) {
      isScheduledCallPast = true;
      pastScheduledTimeText = displayText;
    } else {
      scheduledTimeText = displayText;
    }
  } else if (lead?.scheduledCallAt) {
    const schedDate = new Date(lead.scheduledCallAt);
    if (!Number.isNaN(schedDate.getTime())) {
      const formatted = formatCallbackDisplay({
        preferredCallbackTime: schedDate.toISOString(),
        preferredTimezone: lead.preferredTimezone,
        context: lead.context,
        phoneNumber: lead.phoneNumber,
      });
      if (formatted.isPast) {
        isScheduledCallPast = true;
        pastScheduledTimeText = formatted.combinedText;
      } else {
        scheduledTimeText = formatted.combinedText;
      }
    }
  } else if (hasRawScheduleFlag) {
    scheduledTimeText = 'Callback requested (time pending confirmation)';
  }

  const isCallScheduled = hasRawScheduleFlag && !isScheduledCallPast;

  const lastOutcome = String(latestCall?.callOutcome || lead?.lastCallOutcome || '').toLowerCase();
  const lastCallStatus = String(latestCall?.callStatus || '').toLowerCase();
  const callErrorText = String(latestCall?.callErrorReason || lead?.callErrorReason || '').trim();
  const recentChatText = Array.isArray(latestChat?.messages)
    ? latestChat.messages
        .slice(-12)
        .map((m: any) => m?.content || '')
        .join(' ')
    : '';

  const unreachableOutcome = UNREACHABLE_OUTCOMES.has(lastOutcome);
  const recentSignalText = `${recentChatText} ${latestCall?.callSummary || ''}`.toLowerCase();

  const isUnreachablePhone =
    !isCallScheduled &&
    (unreachableOutcome ||
      lastCallStatus === 'failed' ||
      callStatusLower === 'failed' ||
      Boolean(callErrorText) ||
      followUpStatusLower === 'manual_redial_recommended' ||
      (lastCallStatus !== 'completed' && UNREACHABLE_PATTERN.test(recentSignalText)));

  let reachabilityReason: string | undefined;
  if (callErrorText) {
    reachabilityReason = `Last outbound call attempt failed (${callErrorText})`;
  } else if (unreachableOutcome) {
    reachabilityReason = `Last call outcome: ${lastOutcome.replace(/_/g, ' ')}`;
  } else if (lastCallStatus === 'failed' || callStatusLower === 'failed') {
    reachabilityReason = 'Last outbound call attempt failed to connect';
  } else if (isUnreachablePhone) {
    reachabilityReason = 'Recent chat/call notes indicate phone voicemail or carrier spam protection';
  }

  const detectedScenario: LeadEmailScenario =
    followUpStatusLower === 'auto_retry_scheduled'
      ? 'unreachable_phone'
      : isCallScheduled
        ? 'call_scheduled'
        : isUnreachablePhone
          ? 'unreachable_phone'
          : 'general';

  return {
    isCallScheduled,
    isScheduledCallPast,
    callScheduledState: isCallScheduled ? 'scheduled' : 'not_scheduled',
    scheduledTimeText,
    pastScheduledTimeText,
    isUnreachablePhone,
    detectedScenario,
    reachabilityReason,
  };
}
