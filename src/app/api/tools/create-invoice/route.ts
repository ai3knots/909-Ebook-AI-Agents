import { NextResponse } from 'next/server';
import { createAndSendPaymentLink } from '@/services/billing/paymentLink.service';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';
export const dynamic = 'force-dynamic';

/** Voice-agent tool `create_payment_link`: invoice + chosen payment method + emailed link + email summary. */
export async function POST(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  // 200 even on business failure so the agent can read ok/error and fall back to the human.
  return NextResponse.json(await createAndSendPaymentLink(body));
}
