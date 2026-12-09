/**
 * Parsing of Meta "message seen" webhook events (pure, no imports).
 *
 * Messenger sends  { sender: { id }, timestamp, read: { watermark } }  for the `message_reads` field:
 *   everything we sent before `watermark` (ms since epoch) has been opened.
 * Instagram sends  { sender: { id }, timestamp, read: { mid } }  for `messaging_seen`:
 *   it carries no watermark, so the event time is used as the "opened up to" moment.
 */

export interface ReadReceipt {
  /** The author's ID (PSID / IGSID). */
  psid: string;
  /** Messages we sent before this moment have been opened. */
  seenUpTo: Date;
}

export function parseReadEvent(event: unknown): ReadReceipt | null {
  if (!event || typeof event !== 'object') return null;
  const e = event as {
    sender?: { id?: unknown };
    timestamp?: unknown;
    read?: { watermark?: unknown } | null;
  };
  if (!e.read || typeof e.read !== 'object') return null;

  const psid = typeof e.sender?.id === 'string' ? e.sender.id.trim() : '';
  if (!psid) return null;

  const candidates = [e.read.watermark, e.timestamp];
  for (const raw of candidates) {
    const ms = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
    // Meta timestamps are in milliseconds; sanity-check the range (2001 to ~2096).
    if (Number.isFinite(ms) && ms > 1e12 && ms < 4e12) return { psid, seenUpTo: new Date(ms) };
  }
  return null;
}
