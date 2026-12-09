import connectDB from '@/lib/mongodb';
import ChatReadReceiptModel from '@/models/ChatReadReceipt';
import ChatLogModel from '@/models/ChatLog';
import { parseReadEvent } from '@/lib/followUp/readEvent';

/**
 * Store a Meta "seen" event. Safe to call from a webhook handler: it never throws, never blocks
 * message handling, and only ever moves the "seen up to" time forward.
 */
export async function recordReadReceipt(event: unknown, platform: 'messenger' | 'instagram'): Promise<void> {
  try {
    const receipt = parseReadEvent(event);
    if (!receipt) return;
    await connectDB();

    // 1. Update deduplicated ChatReadReceipt index
    await ChatReadReceiptModel.updateOne(
      { senderPsid: receipt.psid, platform },
      { $max: { seenUpTo: receipt.seenUpTo } },
      { upsert: true }
    );

    // 2. Also keep ChatLogModel.lastSeenAt updated directly
    await ChatLogModel.updateMany(
      { senderPsid: receipt.psid, platform },
      { $max: { lastSeenAt: receipt.seenUpTo } }
    );

    console.log(`👁️ [ReadReceipt] Recorded seen watermark for ${platform}:${receipt.psid} at ${receipt.seenUpTo.toISOString()}`);
  } catch (error: unknown) {
    // A race on the unique index (two events at once) is harmless; anything else is logged only.
    const code = (error as { code?: number } | null)?.code;
    if (code !== 11000) {
      console.error('[FollowUp] Failed to record read receipt:', error instanceof Error ? error.message : error);
    }
  }
}

/** Get latest seen moment for a single session */
export async function getSeenUpTo(
  senderPsid?: string,
  platform: string = 'messenger'
): Promise<Date | null> {
  if (!senderPsid) return null;
  if (platform !== 'messenger' && platform !== 'instagram') return null;
  await connectDB();
  const doc = await ChatReadReceiptModel.findOne({
    senderPsid,
    platform: platform as 'messenger' | 'instagram',
  }).lean();
  if (doc?.seenUpTo) return new Date(doc.seenUpTo);
  return null;
}

/** Latest seen time per author for a batch of chats, keyed `platform:psid`. */
export async function loadSeenUpTo(
  chats: Array<{ senderPsid: string; platform: string }>
): Promise<Map<string, Date>> {
  const map = new Map<string, Date>();
  const psids = [...new Set(chats.map((c) => c.senderPsid).filter(Boolean))];
  if (psids.length === 0) return map;
  await connectDB();
  const docs = await ChatReadReceiptModel.find({ senderPsid: { $in: psids } }).lean();
  for (const d of docs) map.set(`${d.platform}:${d.senderPsid}`, new Date(d.seenUpTo));
  return map;
}
