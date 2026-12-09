/** Runs once when the server starts: wires live visitor events to Web Push alerts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { startPushDispatcher } = await import('@/services/push/pushEvents.service');
  startPushDispatcher();
}
