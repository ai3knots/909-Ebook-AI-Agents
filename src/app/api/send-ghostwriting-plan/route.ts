import { NextResponse } from 'next/server';
import { parsePlanPrice, resolveGhostwritingTierConfig } from '@/lib/ghostwritingPlans';
import { buildGhostwritingSubject, renderGhostwritingProposalEmail } from '@/lib/mail/proposals/ghostwritingProposal';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';

/**
 * Sends the Ghostwriting + Publishing proposal. Sender, phone, signature and reply-to come from the active
 * live-chat settings in the DB (the body's "from" is no longer used for reply-to).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { to, subject, name, price_visible = true, price, plan_tier, cc } = body;
    if (!to) {
      return NextResponse.json({ success: false, message: 'Recipient email ("to") is required.' }, { status: 400 });
    }

    const tier = resolveGhostwritingTierConfig(plan_tier);
    const clientName = (typeof name === 'string' && name.trim()) || 'Author';
    const refId = 'MPH-GW-' + Date.now().toString(36).toUpperCase();
    const identity = await resolveEmailIdentity();

    const res = await sendBrandedEmail({
      identity,
      to,
      ...(typeof cc === 'string' && cc.trim() ? { cc: cc.trim() } : {}),
      subject: subject || buildGhostwritingSubject(tier, clientName, refId),
      text: `Dear ${clientName},\n\nThank you for speaking with us. Please view your official ghostwriting proposal (Ref: ${refId}) in HTML view.`,
      html: renderGhostwritingProposalEmail({
        identity,
        clientName,
        refId,
        tier,
        price: parsePlanPrice(price, tier.defaultPrice),
        priceVisible: Boolean(price_visible),
      }),
      headers: { 'X-Entity-Ref-ID': refId, 'X-Auto-Response-Suppress': 'OOF, AutoReply' },
    });
    if (!res.ok) {
      console.error('Error sending ghostwriting email:', res.error);
      return NextResponse.json({ success: false, message: 'Failed to send ghostwriting email', error: res.error }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: 'Ghostwriting proposal email sent successfully!' });
  } catch (error) {
    console.error('Error sending ghostwriting email:', error);
    return NextResponse.json({ success: false, message: 'Failed to send ghostwriting email', error: String(error) }, { status: 500 });
  }
}
