/**
 * Follow-up window indicator (pure, no imports).
 *
 * Meta only lets us send an ordinary message within 24 hours of the AUTHOR's last message. This turns
 * that rule into a simple state for badges: can a follow-up still go out, is time running out, or has
 * the window already closed. It uses the same deadline as eligibility.ts (24h minus a safety margin).
 */

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const WINDOW_HOURS = 24;
export const WINDOW_MARGIN_MINUTES = 10;
/** Below this much time left, the indicator turns urgent. */
export const CLOSING_SOON_HOURS = 2;

export type FollowUpWindowState =
  /** Not a Messenger/Instagram chat, or nothing to follow up on (no author message). */
  | 'not_applicable'
  /** The author wrote last (or a person replied): no follow-up is needed. */
  | 'answered'
  /** Our message is the last one and the window is open with plenty of time. */
  | 'open'
  /** Open, but less than CLOSING_SOON_HOURS left. */
  | 'closing_soon'
  /** The window has closed: a message can no longer be sent. */
  | 'expired';

export interface FollowUpWindow {
  state: FollowUpWindowState;
  /** Last moment a message can still be sent (ISO), when the state is open / closing_soon / expired. */
  sendBy: string | null;
  /** Milliseconds left until sendBy (negative once expired); null when not applicable. */
  msLeft: number | null;
}

interface WindowMessage {
  role?: string;
  timestamp?: Date | string | null;
}

function toMs(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function getFollowUpWindow(
  platform: string | undefined,
  messages: WindowMessage[] | undefined,
  now: Date | number = new Date()
): FollowUpWindow {
  const none = (state: FollowUpWindowState): FollowUpWindow => ({ state, sendBy: null, msLeft: null });
  if (platform !== 'messenger' && platform !== 'instagram') return none('not_applicable');

  const list = messages || [];
  const last = list[list.length - 1];
  const userTimes = list.map((m) => (m.role === 'user' ? toMs(m.timestamp) : null)).filter((t): t is number => t !== null);
  if (!last || userTimes.length === 0) return none('not_applicable');
  if (last.role !== 'agent') return none('answered');

  const anchor = Math.max(...userTimes);
  const sendByMs = anchor + WINDOW_HOURS * HOUR_MS - WINDOW_MARGIN_MINUTES * MINUTE_MS;
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const msLeft = sendByMs - nowMs;
  const state: FollowUpWindowState =
    msLeft <= 0 ? 'expired' : msLeft < CLOSING_SOON_HOURS * HOUR_MS ? 'closing_soon' : 'open';
  return { state, sendBy: new Date(sendByMs).toISOString(), msLeft };
}

/** "5 h 20 min", "42 min": how long is left, for badges. */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / MINUTE_MS));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
