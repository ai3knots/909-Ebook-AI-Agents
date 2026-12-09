import * as t from '@/lib/mail/template';
import type { EmailIdentity } from '@/lib/mail/template';
import { MARKETING_PLANS, MARKETING_PLANS_LIST, type MarketingPlanDefinition, type MarketingTierKey } from '@/lib/marketingPlansConfig';

/**
 * Marketing plans / bundles proposal email on the shared branded layout. Pure: the caller passes the identity.
 * Every tier uses the brand colour; the tier is told apart by its label, not by colour.
 */

const ASSURANCES = ['100% Ownership Rights and Control.', '100% Royalties Belonging To The Author.', 'Dedicated Marketing Manager.'];
/** "all" means every plan sold today, largest first. Older plans can still be sent one at a time. */
const ALL_TIERS: MarketingTierKey[] = MARKETING_PLANS_LIST.map((p) => p.id).reverse();

export type MarketingPlanChoice = 'all' | MarketingTierKey;
export type MarketingPriceOverrides = Partial<Record<MarketingTierKey, number | string>>;

export interface MarketingProposalInput {
  identity: EmailIdentity;
  clientName: string;
  refId: string;
  planType: MarketingPlanChoice;
  priceVisible: boolean;
  prices?: MarketingPriceOverrides;
}

export function formatMarketingPrice(plan: MarketingPlanDefinition, custom?: number | string): string {
  if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) return `$${Math.round(custom).toLocaleString('en-US')}`;
  if (typeof custom === 'string' && custom.trim()) return custom.trim().startsWith('$') ? custom.trim() : `$${custom.trim()}`;
  return plan.priceLabel;
}

export function buildMarketingSubject(planType: MarketingPlanChoice, clientName: string, refId: string): string {
  const what = planType === 'all' ? 'Marketing Plans' : MARKETING_PLANS[planType].name;
  return `Your ${what} Proposal - ${clientName} [${refId}]`;
}

function marketingCard(plan: MarketingPlanDefinition, p: MarketingProposalInput, featured: boolean): string {
  const body = [
    plan.complimentaryPublishing ? t.banner(plan.complimentaryNote) : '',
    plan.features.every((f) => !f.description)
      ? t.bulletList(plan.features.map((f) => f.title))
      : plan.features.map((f) => t.featureDetail(f.title, f.description || '', f.outcome)).join(''),
  ].join('\n');
  return t.planCard({
    title: plan.name,
    badge: plan.badgeText,
    price: p.priceVisible ? formatMarketingPrice(plan, p.prices?.[plan.id]) : undefined,
    bodyHtml: body,
    featured,
  });
}

export function renderMarketingProposalEmail(p: MarketingProposalInput): string {
  const keys = p.planType === 'all' ? ALL_TIERS : [p.planType];
  return t.renderEmailShell({
    identity: p.identity,
    title: `Your Marketing Plan Proposal - ${t.EMAIL_COMPANY.displayName}`,
    previewLine: 'Marketing plans to maximize your book’s visibility, authority and reader reach.',
    footerRef: `Proposal Ref: #${p.refId}`,
    body: [
      t.greeting(p.clientName),
      t.paragraph("We are thrilled to present our Marketing Plans designed to maximize your book's visibility, authority, and reader reach."),
      ...keys.map((key, i) => marketingCard(MARKETING_PLANS[key], p, i === 0)),
      t.highlightBox('Author Assurances', ASSURANCES),
      t.callButton(p.identity),
      t.signature(p.identity),
    ].join('\n'),
  });
}
