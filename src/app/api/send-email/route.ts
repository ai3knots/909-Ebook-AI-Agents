import { NextResponse } from 'next/server';
import {
  generateExecutiveProposalHtml,
  generateSinglePlanProposalHtml,
  ProposalPrices,
  ProposalPlanType,
  LIVE_DEFAULT_PROPOSAL_PRICES,
  SOCIAL_DEFAULT_PROPOSAL_PRICES,
} from '@/lib/sendProposalEmail';
import { deliverProposalToolEmail } from '@/services/mail/proposalToolEmail.service';
import { logProposalSent, queueProposalRetry } from '@/services/mail/emailOutbox.service';

export type { ProposalPrices, ProposalPlanType };
export { generateExecutiveProposalHtml, generateSinglePlanProposalHtml, LIVE_DEFAULT_PROPOSAL_PRICES, SOCIAL_DEFAULT_PROPOSAL_PRICES };

/** Voice agent send_email tool. A failed send is queued and retried until it goes out (see emailOutbox.service). */
export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    // The webhook may pass channel / plan in the URL only.
    const input = { channel: searchParams.get('channel') || 'live', plan: searchParams.get('plan') || '', ...body };
    if (!input.to) {
      return NextResponse.json({ success: false, message: 'Recipient email ("to") is required.' }, { status: 400 });
    }

    const result = await deliverProposalToolEmail(input);
    if (!result.success) {
      await queueProposalRetry(input, result.error || result.message || 'send failed', 'route');
      return NextResponse.json(
        { success: false, queued_for_retry: true, message: result.message, error: result.error },
        { status: result.error === 'MISSING_SMTP_CONFIG' ? 500 : 400 }
      );
    }
    await logProposalSent(input, result.refId);
    return NextResponse.json({ success: true, refId: result.refId, message: 'Executive proposal email sent successfully!' });
  } catch (error: any) {
    console.error('Error in POST /api/send-email:', error);
    return NextResponse.json({ success: false, message: 'Failed to send email', error: String(error) }, { status: 500 });
  }
}
