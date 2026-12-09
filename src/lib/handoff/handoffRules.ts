/**
 * When the AI caller stops and a salesperson takes the lead over. Pure: no I/O.
 *
 * - 3 calls in a row rejected with SIP 603 (carrier spam block / declined)  → hand over (top priority).
 * - 5 calls in a row that never reached the author (voicemail, no answer, picked up and said
 *   nothing, dial failed, ...)                                               → hand over.
 * A real conversation resets both counts. Calls still ringing or in progress are ignored.
 */
import { extractSipCode } from '@/lib/telephonyDiagnostics';

export const HANDOFF_SIP603_STREAK = 3;
export const HANDOFF_UNCONNECTED_STREAK = 5;
/** A call shorter than this never counts as a conversation. */
const CONNECTED_MIN_SECS = 15;

export type HandoffReason = 'sip_603' | 'unreachable_5_calls';

/** Lower number = higher in the sales queue. */
export const HANDOFF_PRIORITY: Record<HandoffReason, number> = { sip_603: 1, unreachable_5_calls: 2 };

export const HANDOFF_REASON_LABEL: Record<HandoffReason, string> = {
  sip_603: `Blocked: ${HANDOFF_SIP603_STREAK} calls in a row declined (SIP 603)`,
  unreachable_5_calls: `Unreachable: ${HANDOFF_UNCONNECTED_STREAK} calls in a row never connected`,
};

/** Outcomes where the author was never actually reached, however long the call lasted. */
const UNCONNECTED_OUTCOMES = new Set([
  'voicemail',
  'voicemail_or_unanswered',
  'speak_no_word',
  'no_answer',
  'failed',
  'dial_failed',
  'busy',
]);

const IN_FLIGHT_STATUSES = new Set(['initiated', 'in_progress', 'queued', 'ringing', 'dialing']);

export interface HandoffCall {
  callStatus?: string | null;
  callOutcome?: string | null;
  callDurationSecs?: number | null;
  sipCode?: number | null;
  callErrorReason?: string | null;
  /** Set on the call that just failed: it counts even if its log has not been finalised yet. */
  isCurrentFailure?: boolean;
  /** Failure text known by the caller for the current call (may hold the SIP code). */
  failureText?: string | null;
}

export interface HandoffDecision {
  reason: HandoffReason | null;
  unconnectedStreak: number;
  sip603Streak: number;
}

/** SIP code of a call: the stored code, else one written in its error text (never the summary). */
export function callSipCode(call: HandoffCall): number | null {
  return call.sipCode ?? extractSipCode(call.callErrorReason || call.failureText || null);
}

/** True when the AI really talked with the author. */
export function isConnectedCall(call: HandoffCall): boolean {
  if (call.isCurrentFailure) return false;
  const outcome = String(call.callOutcome || '').toLowerCase();
  return (
    call.callStatus === 'completed' &&
    Number(call.callDurationSecs || 0) > CONNECTED_MIN_SECS &&
    !UNCONNECTED_OUTCOMES.has(outcome)
  );
}

function isInFlight(call: HandoffCall): boolean {
  return !call.isCurrentFailure && IN_FLIGHT_STATUSES.has(String(call.callStatus || ''));
}

/** Decide from a lead's calls, NEWEST FIRST. */
export function evaluateHandoff(callsNewestFirst: HandoffCall[]): HandoffDecision {
  let unconnectedStreak = 0;
  let sip603Streak = 0;
  let sipRun = true;

  for (const call of callsNewestFirst) {
    if (isInFlight(call)) continue;
    if (isConnectedCall(call)) break;
    unconnectedStreak++;
    if (sipRun && callSipCode(call) === 603) sip603Streak++;
    else sipRun = false;
  }

  const reason: HandoffReason | null =
    sip603Streak >= HANDOFF_SIP603_STREAK
      ? 'sip_603'
      : unconnectedStreak >= HANDOFF_UNCONNECTED_STREAK
        ? 'unreachable_5_calls'
        : null;
  return { reason, unconnectedStreak, sip603Streak };
}
