import { buildEmailIdentity, type EmailIdentity } from '@/lib/mail/template';
import { renderPublishingAllPlansEmail, renderPublishingSinglePlanEmail } from '@/lib/mail/proposals/publishingProposal';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';

export { PUBLISHING_STEPS, KICKSTARTER_FEATURES, NATIONWIDE_FEATURES, GLOBAL_FEATURES } from '@/lib/publishingPlans';

export interface ProposalPrices {
  global?: string;
  nationwide?: string;
  kickstarter?: string;
}

export type ProposalPlanType = 'all' | 'nationwide' | 'global' | 'kickstarter';

export interface SendProposalEmailOptions {
  to: string;
  name?: string;
  recipientName?: string;
  price_visible?: boolean;
  prices?: ProposalPrices;
  plan?: ProposalPlanType;
  price?: string;
  channel?: 'live' | 'social';
  discount_label?: string;
  subject?: string;
  /** Ignored: replies always go to the active advisor mailbox (EmailIdentity.replyTo). */
  from?: string;
  refId?: string;
  cc?: string;
  htmlBody?: string;
  /** Ignored: the active live-chat advisor name from the DB is used. */
  advisorName?: string;
  customNotes?: string;
  /** Ignored: the active live-chat number from the DB is used. */
  phone?: string;
}

export const LIVE_DEFAULT_PROPOSAL_PRICES: Required<ProposalPrices> = {
  kickstarter: '$699',
  nationwide: '$999',
  global: '$1,799',
};

export const SOCIAL_DEFAULT_PROPOSAL_PRICES: Required<ProposalPrices> = {
  kickstarter: '$199',
  nationwide: '$399',
  global: '$599',
};

// Default fallback for legacy compatibility
export const DEFAULT_PROPOSAL_PRICES = LIVE_DEFAULT_PROPOSAL_PRICES;

const newRefId = () => 'MPH-' + Date.now().toString(36).toUpperCase();
const authorName = (raw?: string) => (raw && raw.trim() ? raw.trim() : 'Author');

/**
 * Single-plan proposal HTML. Kept with its original signature for existing importers; live sends go through
 * sendProposalEmailDirect, which passes the DB identity. Without one, advisorName/phone build it.
 */
export function generateSinglePlanProposalHtml(
  clientName: string,
  refId: string,
  planType: 'nationwide' | 'global' | 'kickstarter',
  price: string,
  priceVisible: boolean = true,
  discountLabel?: string,
  advisorName?: string,
  phone?: string,
  customNotes?: string,
  identity?: EmailIdentity
): string {
  return renderPublishingSinglePlanEmail({
    identity: identity || buildEmailIdentity({ advisorName, advisorPhone: phone }),
    clientName: authorName(clientName),
    refId: refId || newRefId(),
    planType,
    price,
    priceVisible,
    discountLabel,
    customNotes,
  });
}

/** Three-plan proposal HTML. Same identity rules as generateSinglePlanProposalHtml. */
export function generateExecutiveProposalHtml(
  clientName?: string,
  refId?: string,
  priceVisible: boolean = true,
  prices: ProposalPrices = LIVE_DEFAULT_PROPOSAL_PRICES,
  advisorName?: string,
  phone?: string,
  customNotes?: string,
  identity?: EmailIdentity
): string {
  return renderPublishingAllPlansEmail({
    identity: identity || buildEmailIdentity({ advisorName, advisorPhone: phone }),
    clientName: authorName(clientName),
    refId: refId || newRefId(),
    priceVisible,
    prices: {
      global: prices?.global || LIVE_DEFAULT_PROPOSAL_PRICES.global,
      nationwide: prices?.nationwide || LIVE_DEFAULT_PROPOSAL_PRICES.nationwide,
      kickstarter: prices?.kickstarter || LIVE_DEFAULT_PROPOSAL_PRICES.kickstarter,
    },
    customNotes,
  });
}

function resolvePrices(options: SendProposalEmailOptions): Required<ProposalPrices> {
  const defaults = options.channel === 'social' ? SOCIAL_DEFAULT_PROPOSAL_PRICES : LIVE_DEFAULT_PROPOSAL_PRICES;
  return {
    kickstarter: options.prices?.kickstarter || defaults.kickstarter,
    nationwide: options.prices?.nationwide || defaults.nationwide,
    global: options.prices?.global || defaults.global,
  };
}

function buildProposalHtml(o: SendProposalEmailOptions, plan: ProposalPlanType, clientName: string, refId: string, identity: EmailIdentity): string {
  if (o.htmlBody) return o.htmlBody;
  const prices = resolvePrices(o);
  const priceVisible = o.price_visible ?? true;
  if (plan === 'nationwide' || plan === 'global' || plan === 'kickstarter') {
    return generateSinglePlanProposalHtml(clientName, refId, plan, o.price || prices[plan], priceVisible, o.discount_label, undefined, undefined, o.customNotes, identity);
  }
  return generateExecutiveProposalHtml(clientName, refId, priceVisible, prices, undefined, undefined, o.customNotes, identity);
}

/**
 * Direct server-side proposal email sender (single plan or all three plans). The sender name, phone,
 * signature and reply-to come from the active live-chat settings in the DB.
 */
export async function sendProposalEmailDirect(options: SendProposalEmailOptions): Promise<{
  success: boolean;
  refId?: string;
  message: string;
  error?: string;
}> {
  const to = options.to?.trim();
  if (!to || !to.includes('@')) {
    return { success: false, message: 'A valid recipient email address is required.' };
  }
  const clientName = authorName(options.recipientName || options.name);
  const refId = options.refId || newRefId();
  const plan = (options.plan || 'all').toLowerCase().trim() as ProposalPlanType;
  const identity = await resolveEmailIdentity();
  const planDisplay = plan !== 'all' ? `${plan.toUpperCase()} Plan` : 'Publishing Proposal';

  const res = await sendBrandedEmail({
    identity,
    to,
    ...(options.cc?.trim() ? { cc: options.cc.trim() } : {}),
    subject: options.subject || `Your ${planDisplay} - ${clientName} [${refId}]`,
    text: `Dear ${clientName},\n\nThank you for speaking with us. Please view your official publishing proposal (Ref: ${refId}) in HTML view.`,
    html: buildProposalHtml(options, plan, clientName, refId, identity),
    // Keeps each proposal its own thread in Gmail and stops out-of-office auto-replies.
    headers: { 'X-Entity-Ref-ID': refId, 'X-Auto-Response-Suppress': 'OOF, AutoReply' },
  });
  if (!res.ok) {
    console.error('❌ [Proposal Email] Error sending email direct:', res.error);
    return { success: false, message: res.error || 'Failed to send proposal email', error: res.error };
  }
  console.log(`📧 [Proposal Email] Sent to ${to} (${clientName}) [Ref: ${refId}] - Mode: ${plan}, Channel: ${options.channel || 'live'}`);
  return { success: true, refId, message: `Executive proposal email (${plan}) sent successfully.` };
}
