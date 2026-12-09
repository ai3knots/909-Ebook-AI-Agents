import { setVapidDetails, sendNotification } from 'web-push';
import connectDB from '@/lib/mongodb';
import PushSubscriptionModel from '@/models/PushSubscription';
import type { BrandKey } from '@/lib/brands';

/**
 * Sends Web Push alerts to the browsers subscribed for a brand. Needs VAPID_PUBLIC_KEY,
 * VAPID_PRIVATE_KEY and (optional) VAPID_SUBJECT in the environment; without them every call is a
 * quiet no-op, so the app runs fine before push is set up. Never throws into callers.
 */
export interface PushPayload {
  title: string;
  body: string;
  /** Dashboard path opened when the alert is clicked. */
  url?: string;
  /** Alerts with the same tag replace each other (one per chat or visitor). */
  tag?: string;
  /** Make a replaced alert chime again. */
  renotify?: boolean;
  icon?: string;
}

const PUSH_TTL_SECONDS = 60 * 60;
const GONE_STATUS_CODES = new Set([404, 410]);

let vapidReady: boolean | null = null;

function setUpVapid(): boolean {
  if (vapidReady !== null) return vapidReady;
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    vapidReady = false;
    return false;
  }
  const subject = process.env.VAPID_SUBJECT?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://localhost';
  setVapidDetails(subject, publicKey, privateKey);
  vapidReady = true;
  return true;
}

export function isPushConfigured(): boolean {
  return setUpVapid();
}

export function getVapidPublicKey(): string {
  return setUpVapid() ? process.env.VAPID_PUBLIC_KEY!.trim() : '';
}

type StoredSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

async function sendOne(sub: StoredSubscription, body: string): Promise<string | null> {
  try {
    await sendNotification(sub, body, { TTL: PUSH_TTL_SECONDS, urgency: 'high' });
    return null;
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    return status && GONE_STATUS_CODES.has(status) ? sub.endpoint : null;
  }
}

export async function sendPushToBrand(brand: BrandKey, payload: PushPayload): Promise<void> {
  if (!setUpVapid()) return;
  try {
    await connectDB();
    const subs = (await PushSubscriptionModel.find({ brands: brand }).select('endpoint keys').lean()) as StoredSubscription[];
    if (subs.length === 0) return;

    const body = JSON.stringify(payload);
    const results = await Promise.all(subs.map((sub) => sendOne(sub, body)));
    const expired = results.filter((endpoint): endpoint is string => Boolean(endpoint));
    if (expired.length > 0) await PushSubscriptionModel.deleteMany({ endpoint: { $in: expired } });
  } catch (err) {
    console.warn('[WebPush] Non-fatal send error:', err instanceof Error ? err.message : err);
  }
}
