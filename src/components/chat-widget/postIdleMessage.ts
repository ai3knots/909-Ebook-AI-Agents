import type { FollowUpDispatchResult } from './useInactivityEscalation';

/**
 * Saves a follow-up nudge on the server.
 * 'blocked': the server refused it (sales takeover, bot off, or the quiet-spell cap), stop the series.
 * 'skipped': only this step was dropped (a contact ask when the contact is already on file).
 * A network failure still lets the visitor see the message.
 */
export async function postIdleMessage(
  apiEndpoint: string,
  payload: Record<string, unknown>
): Promise<FollowUpDispatchResult> {
  try {
    const res = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'inactivity_check', ...payload }),
    });
    const data = await res.json();
    if (data?.blocked === true) return 'blocked';
    if (data?.skipped === true) return 'skipped';
    return 'sent';
  } catch (e) {
    console.warn('Idle sync err:', e);
    return 'sent';
  }
}
