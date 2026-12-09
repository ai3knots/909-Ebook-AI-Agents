/**
 * Saves an idle nudge / silence check-in on the server.
 * Returns false only when the server refused it (sales takeover or check-in cap).
 * A network failure still lets the visitor see the message.
 */
export async function postIdleMessage(
  apiEndpoint: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  try {
    const res = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'inactivity_check', ...payload }),
    });
    const data = await res.json();
    return data?.blocked !== true;
  } catch (e) {
    console.warn('Idle sync err:', e);
    return true;
  }
}
