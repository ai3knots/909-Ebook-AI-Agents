import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import PushSubscriptionModel from '@/models/PushSubscription';
import { getSessionUser } from '@/lib/auth';
import { normalizeUserBrands } from '@/lib/brands/dashboard';
import { getVapidPublicKey } from '@/services/push/webPush.service';

/**
 * Browser push subscriptions for the signed-in dashboard user.
 *   GET    -> { configured, publicKey }
 *   POST   { subscription }  saves (or refreshes) this browser
 *   DELETE { endpoint }      removes this browser
 */
interface SubscriptionBody {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

const unauthorized = () => NextResponse.json({ error: 'Not signed in' }, { status: 401 });

function readSubscription(raw: SubscriptionBody | undefined) {
  const endpoint = typeof raw?.endpoint === 'string' ? raw.endpoint : '';
  const p256dh = typeof raw?.keys?.p256dh === 'string' ? raw.keys.p256dh : '';
  const auth = typeof raw?.keys?.auth === 'string' ? raw.keys.auth : '';
  if (!endpoint.startsWith('https://') || !p256dh || !auth) return null;
  return { endpoint, keys: { p256dh, auth } };
}

export async function GET() {
  const publicKey = getVapidPublicKey();
  return NextResponse.json({ configured: Boolean(publicKey), publicKey });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const body = await request.json().catch(() => null);
  const subscription = readSubscription(body?.subscription);
  if (!subscription) return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 });

  await connectDB();
  await PushSubscriptionModel.updateOne(
    { endpoint: subscription.endpoint },
    {
      $set: {
        userId: String(user.id),
        brands: normalizeUserBrands(user.brands),
        keys: subscription.keys,
        userAgent: request.headers.get('user-agent')?.slice(0, 300) || undefined,
        lastSeenAt: new Date(),
      },
    },
    { upsert: true }
  );
  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return unauthorized();

  const body = await request.json().catch(() => null);
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : '';
  if (!endpoint) return NextResponse.json({ error: 'Missing endpoint' }, { status: 400 });

  await connectDB();
  await PushSubscriptionModel.deleteOne({ endpoint, userId: String(user.id) });
  return NextResponse.json({ success: true });
}
