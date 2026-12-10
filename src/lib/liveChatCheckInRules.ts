/** Fallback when the admin settings hold no limit for silence check-ins ("Are we still connected?"). */
export const DEFAULT_MAX_SILENCE_CHECKINS = 5;
/** Highest limit the settings screen accepts. 0 switches silence check-ins off. */
export const SILENCE_CHECKINS_UPPER_LIMIT = 20;

export interface CheckInHistoryMessage {
  role?: string;
  text?: string;
  content?: string;
}

/**
 * A silence check-in may go out while the chat is under the cap and the visitor
 * has replied since the previous one. An ignored check-in ends the series.
 * Counted from the chat history, so a page reload does not reset it.
 */
export function canSendSilenceCheckIn(
  messages: CheckInHistoryMessage[],
  checkInText: string,
  maxCheckIns: number = DEFAULT_MAX_SILENCE_CHECKINS
): boolean {
  const target = checkInText.trim();
  let sent = 0;
  let repliedSinceLast = true;

  for (const message of messages) {
    if (message.role === 'user') {
      repliedSinceLast = true;
    } else if ((message.text || message.content || '').trim() === target) {
      sent += 1;
      repliedSinceLast = false;
    }
  }

  return sent < maxCheckIns && repliedSinceLast;
}

export interface FollowUpHistoryMessage extends CheckInHistoryMessage {
  mid?: string;
}

/** mid prefixes that mark the first post-interaction follow-up of a quiet spell (new and old widget). */
const SERIES_START_MID_PREFIXES = ['fu_post_start_', 'inact_step_1_'];

function isSeriesStart(message: FollowUpHistoryMessage): boolean {
  const mid = message.mid || '';
  return SERIES_START_MID_PREFIXES.some((prefix) => mid.startsWith(prefix));
}

/**
 * A new quiet spell may start the post-interaction follow-ups while the chat is under the cap
 * and the visitor has replied since the previous spell started. Counted by message id, so editing
 * a follow-up's text never resets the count; a page reload does not reset it either.
 */
export function canStartFollowUpSeries(
  messages: FollowUpHistoryMessage[],
  maxSeries: number = DEFAULT_MAX_SILENCE_CHECKINS
): boolean {
  let started = 0;
  let repliedSinceLast = true;
  for (const message of messages) {
    if (message.role === 'user') {
      repliedSinceLast = true;
    } else if (isSeriesStart(message)) {
      started += 1;
      repliedSinceLast = false;
    }
  }
  return started < maxSeries && repliedSinceLast;
}
