import { NextResponse } from 'next/server';
import { buildMarketingSubject, renderMarketingProposalEmail, type MarketingPlanChoice } from '@/lib/mail/proposals/marketingProposal';
import { MARKETING_PLANS, type MarketingTierKey } from '@/lib/marketingPlansConfig';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';

const PLAN_CHOICES: MarketingPlanChoice[] = ['all', ...(Object.keys(MARKETING_PLANS) as MarketingTierKey[])];

/**
 * Sends the Marketing plans / bundles proposal. Sender, phone, signature and reply-to come from the active
 * live-chat settings in the DB (the body's "from" is no longer used for reply-to).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { to, subject, name, planType = 'all', price_visible = true, starterPrice, silverPrice, goldPrice, twoMonthPrice, threeMonthPrice, cc } = body;
    if (!to) {
      return NextResponse.json({ success: false, message: 'Recipient email ("to") is required.' }, { status: 400 });
    }
    if (!PLAN_CHOICES.includes(planType)) {
      return NextResponse.json(
        { success: false, message: `Invalid planType. Must be one of: ${PLAN_CHOICES.join(', ')}.` },
        { status: 400 }
      );
    }

    const plan = planType as MarketingPlanChoice;
    const clientName = (typeof name === 'string' && name.trim()) || 'Author';
    const refId = 'MPH-MKT-' + Date.now().toString(36).toUpperCase();
    const identity = await resolveEmailIdentity();

    const res = await sendBrandedEmail({
      identity,
      to,
      ...(typeof cc === 'string' && cc.trim() ? { cc: cc.trim() } : {}),
      subject: subject || buildMarketingSubject(plan, clientName, refId),
      text: `Dear ${clientName},\n\nPlease view your official marketing proposal (Ref: ${refId}) in HTML view.`,
      html: renderMarketingProposalEmail({
        identity,
        clientName,
        refId,
        planType: plan,
        priceVisible: Boolean(price_visible),
        prices: { starter: starterPrice, silver: silverPrice, gold: goldPrice, two_month: twoMonthPrice, three_month: threeMonthPrice },
      }),
      headers: { 'X-Entity-Ref-ID': refId, 'X-Auto-Response-Suppress': 'OOF, AutoReply' },
    });
    if (!res.ok) {
      console.error('Error sending marketing email:', res.error);
      return NextResponse.json({ success: false, message: 'Failed to send marketing email', error: res.error }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: 'Marketing proposal email sent successfully!' });
  } catch (error) {
    console.error('Error sending marketing email:', error);
    return NextResponse.json({ success: false, message: 'Failed to send marketing email', error: String(error) }, { status: 500 });
  }
}
