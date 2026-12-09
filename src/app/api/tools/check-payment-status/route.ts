import { after, NextResponse } from 'next/server';
import { notifyProjectManagerByToken } from '@/services/billing/projectManagerEmail.service';
import { getEffectiveInvoiceStatus } from '@/services/billing/paymentStatus.service';
import { markInvoicePaid } from '@/services/billing/billingState.service';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';
export const dynamic = 'force-dynamic';

async function respond(token: string) {
  const status = await getEffectiveInvoiceStatus(token, { countCheck: true });
  if (status.paid) {
    await markInvoicePaid(token);
    // The author is on the call: email the project manager after the reply, never before it.
    after(() => notifyProjectManagerByToken(token));
  }
  return NextResponse.json({
    ok: status.ok,
    paid: status.paid,
    status: status.status || (status.paid ? 'paid' : 'pending'),
    message: status.paid ? 'Payment received.' : status.ok ? 'Invoice is not paid yet.' : status.error || 'Could not check the invoice.',
  });
}

/** Voice-agent tool `check_payment_status`: live payment status (real, or simulated for allowlisted test invoices). */
export async function GET(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  return respond(new URL(request.url).searchParams.get('token') || '');
}

export async function POST(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  return respond(String(body.token || body.share_token || ''));
}
