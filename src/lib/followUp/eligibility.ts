/**
 * Pure follow-up eligibility logic (no I/O, no imports).
 *
 * Decides whether an unanswered Messenger / Instagram chat is due for an AI
 * follow-up. Everything the decision needs is passed in, so this file can be
 * unit-tested without a database (see scripts/test_followup_eligibility.ts).
 */

export type FollowUpChannel = 'messenger' | 'instagram';
/**
 * dry_run: generate drafts, hidden, never sent.
 * draft:   generate drafts shown for a human to approve and send (workflow A).
 * auto:    reserved for fully automatic sending (workflow C); not wired up yet.
 */
export type FollowUpMode = 'dry_run' | 'draft' | 'auto';

export interface FollowUpSettingsValues {
  mode: FollowUpMode;
  channels: Record<FollowUpChannel, boolean>;
  /** Follow up this many hours after our last message if the author has NOT opened it. */
  unseenAfterHours: number;
  /** Follow up this many hours after our last message if it was opened but not answered. */
  seenAfterHours: number;
  /** Meta's standard messaging window, counted from the author's last message. */
  messagingWindowHours: number;
  /** Safety margin kept before the window closes. */
  windowMarginMinutes: number;
  /** A draft is generated at least this long before the send-by deadline, so a person can review it. */
  reviewBufferMinutes: number;
  /** How many follow-ups may be sent per conversation (1 or 2). */
  maxFollowUps: number;
  /**
   * When "seen" tracking was switched on. Our messages sent before this have unknown seen status.
   * null = seen tracking is off and every chat is treated as "unknown".
   */
  readReceiptsSince: Date | null;
  sendWindowStartHour: number;
  sendWindowEndHour: number;
  timeZone: string;
  maxSendsPerRun: number;
  maxSendsPerDay: number;
  excludeVoiceCallLeads: boolean;
  allowlistPsids: string[];
  goLiveAt: Date | null;
  recentAdminReplyHours: number;
  lastHourAutoSendEnabled: boolean;
  lastHourWindowMinutes: number;
}

export const DEFAULT_FOLLOWUP_SETTINGS: FollowUpSettingsValues = {
  mode: 'draft',
  channels: { messenger: true, instagram: true },
  unseenAfterHours: 4,
  seenAfterHours: 7,
  messagingWindowHours: 24,
  windowMarginMinutes: 10,
  reviewBufferMinutes: 30,
  maxFollowUps: 1,
  readReceiptsSince: null,
  sendWindowStartHour: 9,
  sendWindowEndHour: 21,
  timeZone: 'America/New_York',
  maxSendsPerRun: 20,
  maxSendsPerDay: 100,
  excludeVoiceCallLeads: false,
  allowlistPsids: [],
  goLiveAt: null,
  recentAdminReplyHours: 24,
  lastHourAutoSendEnabled: true,
  lastHourWindowMinutes: 60,
};

export interface FollowUpChatMessage {
  role: 'user' | 'agent' | 'admin';
  content?: string;
  timestamp?: Date | string | null;
}

export interface FollowUpChatSnapshot {
  platform?: string | null;
  senderPsid?: string | null;
  agentEnabled?: boolean | null;
  chatStatus?: string | null;
  chatOutcome?: string | null;
  updatedAt?: Date | string | null;
  messages: FollowUpChatMessage[];
  /** True when the linked lead has any CallLog or an active/finished call. */
  leadHasCallHistory?: boolean;
  /** Latest time up to which the author has opened our messages (from Meta read events), if known. */
  seenUpTo?: Date | string | null;
}

/** Whether the author has opened our last message. "unknown" when seen tracking was not active for it. */
export type SeenStatus = 'seen' | 'unseen' | 'unknown';

export interface FollowUpStateSnapshot {
  /** Number of follow-ups already sent in this cycle. */
  step: number;
  status?: 'pending' | 'claimed' | 'cancelled' | 'failed' | 'completed';
  optedOut?: boolean;
  firstSentAt?: Date | string | null;
}

export type EligibilityReason =
  | 'eligible'
  | 'unsupported_platform'
  | 'channel_disabled'
  | 'invalid_psid'
  | 'not_in_allowlist'
  | 'opted_out'
  | 'stop_requested'
  | 'cycle_complete'
  | 'cycle_cancelled'
  | 'human_takeover'
  | 'no_user_message'
  | 'voice_call_lead'
  | 'last_message_not_agent'
  | 'recent_admin_reply'
  | 'before_go_live'
  | 'user_replied'
  | 'outside_messaging_window'
  | 'not_due';

export interface EligibilityResult {
  eligible: boolean;
  /** Which follow-up this would be (1 or 2); null when not determinable. */
  step: 1 | 2 | null;
  reason: EligibilityReason;
  /** When the next follow-up becomes (or became) due. */
  dueAt?: Date;
  /**
   * True when the cycle can never succeed (user replied, asked to stop, Meta window
   * expired). Callers should record this and stop re-evaluating the chat.
   */
  terminal: boolean;
  /** On eligible results: excerpt of an author message that reads like a decline, to warn the reviewer. */
  declineSignal?: string;
  /** Last moment a message can still be sent inside Meta's messaging window (with safety margin). */
  sendBy?: Date;
  /** Whether our last message has been opened, as far as we know. */
  seenStatus?: SeenStatus;
}

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** An explicit request to stop being contacted. This is the one thing that always blocks a follow-up. */
const STOP_REQUEST_PATTERN =
  /(^\s*stop[.!\s]*$)|\b(please stop|stop (messaging|texting|contacting|emailing|sending|calling|spamming)|unsubscribe|opt[\s-]?out|leave me alone|remove me|(do not|don'?t|dont) (contact|message|text|call|email) me|no interest( whatsoever)?|zero interest|trying to (delete|close|remove|exit|hide).*ad|hit the (x|close) button|ad was playing on.*reel|fix your ai)\b/i;

/** Softer or ambiguous "no" signals. These never block a follow-up; they only flag the draft for a human. */
const DECLINE_SIGNAL_PATTERN =
  /(^\s*no[.!\s]*$)|\b(not interested|no thanks?|no thank you|no ty|nope|not now|not ready|not looking|not requesting|not right now|not at this time|no need|already (have|published|got|done)|by accident|accidental(ly)?|my mistake|wrong (person|number|page)|oops|swamped|too busy|can'?t add)\b/i;

/**
 * True when a lead has been through the voice-call flow: it has CallLog history,
 * an ElevenLabs conversation, or a call status other than empty/"pending".
 * Chat-captured leads that were never called stay "pending" and do not match.
 */
export function isVoiceCallLead(
  lead: { callStatus?: string | null; elevenlabsConversationId?: string | null } | null | undefined,
  hasCallLog: boolean
): boolean {
  if (!lead) return false;
  if (hasCallLog || lead.elevenlabsConversationId) return true;
  const status = (lead.callStatus || '').trim();
  return status !== '' && status !== 'pending';
}

/** True when a user message is an explicit request to stop being contacted. */
export function detectStopRequest(text?: string | null): boolean {
  if (!text) return false;
  return STOP_REQUEST_PATTERN.test(text);
}

/**
 * Returns a short excerpt of the most recent author message that reads like a decline
 * (not interested, not now, accidental click, ...), or null. Used to warn the reviewer;
 * it never prevents a draft.
 */
export function findDeclineSignal(messages: FollowUpChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === 'user' && m.content && DECLINE_SIGNAL_PATTERN.test(m.content)) {
      return m.content.replace(/\s+/g, ' ').trim().slice(0, 120);
    }
  }
  return null;
}

function toMs(value?: Date | string | null): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * True when `now` is inside the configured daily send window, evaluated in the
 * configured time zone. Falls back to "closed" for an invalid time zone.
 */
export function isWithinSendWindow(now: Date, settings: FollowUpSettingsValues): boolean {
  try {
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: settings.timeZone,
        hour: 'numeric',
        hourCycle: 'h23',
      }).format(now)
    );
    if (Number.isNaN(hour)) return false;
    const { sendWindowStartHour: start, sendWindowEndHour: end } = settings;
    if (start === end) return false;
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
  } catch {
    return false;
  }
}

function result(
  reason: EligibilityReason,
  extra: Partial<EligibilityResult> = {}
): EligibilityResult {
  return {
    eligible: reason === 'eligible',
    step: null,
    reason,
    terminal: false,
    ...extra,
  };
}

/**
 * Decide whether a chat is due for its next follow-up. Does NOT check the daily
 * send window, caps, kill switch or circuit breaker; the caller handles those.
 */
export function evaluateEligibility(
  chat: FollowUpChatSnapshot,
  state: FollowUpStateSnapshot,
  settings: FollowUpSettingsValues,
  now: Date = new Date()
): EligibilityResult {
  const nowMs = now.getTime();

  // --- Channel / identity -------------------------------------------------
  if (chat.platform !== 'messenger' && chat.platform !== 'instagram') {
    return result('unsupported_platform');
  }
  if (!settings.channels[chat.platform]) return result('channel_disabled');

  const psid = (chat.senderPsid || '').trim();
  if (!psid || /^(test|web|visitor)_/i.test(psid)) return result('invalid_psid');
  if (settings.allowlistPsids.length > 0 && !settings.allowlistPsids.includes(psid)) {
    return result('not_in_allowlist');
  }

  // --- Cycle state --------------------------------------------------------
  if (state.optedOut) return result('opted_out', { terminal: true });
  if (state.status === 'cancelled') return result('cycle_cancelled', { terminal: true });
  if (state.status === 'completed' || state.step >= Math.min(2, Math.max(1, settings.maxFollowUps))) {
    return result('cycle_complete', { terminal: true });
  }

  // --- Conversation content ----------------------------------------------
  if (
    chat.agentEnabled === false &&
    (chat.chatOutcome === 'Human Takeover' || chat.chatOutcome === 'Opted Out / Unsubscribed')
  ) {
    return result(chat.chatOutcome === 'Human Takeover' ? 'human_takeover' : 'opted_out', { terminal: true });
  }

  const messages = chat.messages || [];
  const userMessages = messages.filter((m) => m.role === 'user');
  if (userMessages.length === 0) return result('no_user_message');

  if (userMessages.some((m) => detectStopRequest(m.content))) {
    return result('stop_requested', { terminal: true });
  }

  if (
    settings.excludeVoiceCallLeads &&
    (chat.leadHasCallHistory || /^call (triggered|scheduled)$/i.test((chat.chatOutcome || '').trim()))
  ) {
    return result('voice_call_lead');
  }

  const last = messages[messages.length - 1];
  const isCompletedChat = chat.chatStatus === 'completed';
  if (!last) return result('no_user_message');
  if (last.role !== 'agent' && !isCompletedChat) return result('last_message_not_agent');

  const lastMs = toMs(last.timestamp) ?? toMs(chat.updatedAt);
  if (lastMs === null) return result('last_message_not_agent');

  const lastAdmin = [...messages].reverse().find((m) => m.role === 'admin');
  const lastAdminMs = lastAdmin ? toMs(lastAdmin.timestamp) : null;
  if (lastAdminMs !== null && nowMs - lastAdminMs < settings.recentAdminReplyHours * HOUR_MS) {
    return result('recent_admin_reply');
  }

  const lastUserMs = userMessages.reduce<number | null>((max, m) => {
    const ms = toMs(m.timestamp);
    return ms !== null && (max === null || ms > max) ? ms : max;
  }, null);

  // --- Messaging window (counted from the AUTHOR's last message, as Meta counts it) ---
  const anchorUserMs = lastUserMs ?? lastMs;
  const deadlineMs = anchorUserMs + settings.messagingWindowHours * HOUR_MS - settings.windowMarginMinutes * MINUTE_MS;
  const latestDueMs = deadlineMs - settings.reviewBufferMinutes * MINUTE_MS;

  // --- Has the author opened our last message? ---
  let seenStatus: SeenStatus = 'unknown';
  const trackingSinceMs = settings.readReceiptsSince ? settings.readReceiptsSince.getTime() : null;
  if (trackingSinceMs !== null && lastMs >= trackingSinceMs) {
    const seenMs = toMs(chat.seenUpTo);
    seenStatus = seenMs !== null && seenMs >= lastMs ? 'seen' : 'unseen';
  }

  // --- Which follow-up, and when is it due ------------------------------------
  let step: 1 | 2;

  if (state.step === 0) {
    step = 1;
    if (settings.goLiveAt && lastMs < settings.goLiveAt.getTime()) {
      return result('before_go_live');
    }
  } else {
    step = 2;
    const firstSentMs = toMs(state.firstSentAt);
    if (firstSentMs === null) return result('cycle_cancelled', { terminal: true });
    if (lastUserMs !== null && lastUserMs > firstSentMs) {
      return result('user_replied', { terminal: true });
    }
  }

  // Not opened: nudge after unseenAfterHours. Opened or unknown: wait seenAfterHours, but never so
  // late that nobody has time to review the draft before the window closes.
  const dueMs =
    seenStatus === 'unseen'
      ? lastMs + settings.unseenAfterHours * HOUR_MS
      : Math.min(lastMs + settings.seenAfterHours * HOUR_MS, latestDueMs);

  const sendBy = new Date(deadlineMs);
  if (nowMs > deadlineMs || dueMs > deadlineMs) {
    return result('outside_messaging_window', { step, dueAt: new Date(dueMs), sendBy, seenStatus, terminal: true });
  }

  if (nowMs < dueMs) return result('not_due', { step, dueAt: new Date(dueMs), sendBy, seenStatus });

  return result('eligible', {
    step,
    dueAt: new Date(dueMs),
    sendBy,
    seenStatus,
    declineSignal: findDeclineSignal(messages) ?? undefined,
  });
}
