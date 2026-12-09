import { NextResponse } from 'next/server';
import { getPaymentOptions } from '@/services/billing/paymentOptions.service';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';
export const dynamic = 'force-dynamic';

/** Voice-agent tool `get_payment_options`: which payment methods to offer for this amount, in order. */
export async function POST(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  // 200 even on business failure so the agent can read ok/error and fall back to the human.
  return NextResponse.json(await getPaymentOptions(body.amount));
}
