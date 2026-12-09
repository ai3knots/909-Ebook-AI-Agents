import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { toBrandKey, type BrandKey } from '@/lib/brands';

/**
 * Which brand a live chat session belongs to, for filtering realtime events per dashboard workspace.
 * The brand is stamped once on the ChatLog and never changes, so answers are cached in memory.
 * Unknown sessions (no ChatLog yet) are not cached, so the next event looks them up again.
 */
const CACHE_LIMIT = 5000;
const cache = new Map<string, BrandKey>();
const pending = new Map<string, Promise<BrandKey | null>>();

function remember(sessionId: string, brand: BrandKey): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(sessionId, brand);
}

async function loadSessionBrand(sessionId: string): Promise<BrandKey | null> {
  await connectDB();
  const doc = await ChatLogModel.findOne({ senderPsid: sessionId }).select('brand').lean<{ brand?: string }>();
  if (!doc) return null;
  const brand = toBrandKey(doc.brand);
  remember(sessionId, brand);
  return brand;
}

/** The session's brand, or null when no chat exists for it yet. */
export async function getSessionBrandCached(sessionId: string): Promise<BrandKey | null> {
  if (!sessionId) return null;
  const hit = cache.get(sessionId);
  if (hit) return hit;
  const inFlight = pending.get(sessionId);
  if (inFlight) return inFlight;
  const lookup = loadSessionBrand(sessionId).finally(() => pending.delete(sessionId));
  pending.set(sessionId, lookup);
  return lookup;
}
