import { NextResponse } from 'next/server';
import { recordInvoiceCreated } from '@/services/billing/billingState.service';
import { isToolRequestAuthorized, toolUnauthorizedResponse } from '@/lib/toolAuth';

export const dynamic = 'force-dynamic';

/** Tool `save_billing_state`: Sarah calls it right after create_invoice so later calls remember the invoice. */
export async function POST(request: Request) {
  if (!isToolRequestAuthorized(request)) return toolUnauthorizedResponse();
  const body = await request.json().catch(() => ({}));
  if (!body.share_token) return NextResponse.json({ ok: false, error: 'share_token is required.' });

  await recordInvoiceCreated({
    phone: body.phone,
    email: body.email,
    shareToken: String(body.share_token),
    invoiceNumber: body.invoice_number ? String(body.invoice_number) : undefined,
    amount: Number(body.amount) || undefined,
    plan: body.plan ? String(body.plan) : undefined,
    track: body.service_track ? String(body.service_track) : undefined,
  });
  return NextResponse.json({ ok: true });
}
