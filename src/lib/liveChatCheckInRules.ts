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
