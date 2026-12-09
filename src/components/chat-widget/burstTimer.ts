import type { WidgetSyncSharedRefs } from './useWidgetSync';

/** Visitors often split one question over several bubbles, so wait for a short quiet spell before replying. */
const QUIET_MS = 3000;
const MAX_WAIT_MS = 8000;
export const QUICK_REPLY_WAIT_MS = 600;

export interface BurstState {
  firstQueuedAt: number | null;
}

/** (Re)starts the quiet-spell timer, never holding the first queued message longer than MAX_WAIT_MS. */
export function scheduleBurst(refs: WidgetSyncSharedRefs, burst: BurstState, run: () => void, quietMs: number = QUIET_MS) {
  const timerRef = refs.burstDebounceTimerRef;
  if (timerRef.current) clearTimeout(timerRef.current);
  burst.firstQueuedAt ??= Date.now();
  const remaining = Math.max(0, burst.firstQueuedAt + MAX_WAIT_MS - Date.now());
  timerRef.current = setTimeout(() => {
    timerRef.current = null;
    burst.firstQueuedAt = null;
    run();
  }, Math.min(quietMs, remaining));
}

/** "Alex is typing" never appears sooner than this after the visitor's message: an instant indicator reads as a bot. */
const MIN_TYPING_DELAY_MS = 2500;

/** How long to keep waiting before the typing indicator may show (a higher admin setting wins). */
export function typingWaitMs(refs: WidgetSyncSharedRefs): number {
  const configuredMs = (refs.runtimeDelayConfigRef.current?.preTypingDelaySeconds ?? 0) * 1000;
  const dueAt = refs.lastUserMessageSentAtRef.current + Math.max(configuredMs, MIN_TYPING_DELAY_MS);
  return Math.max(0, Math.round(dueAt - Date.now()));
}
