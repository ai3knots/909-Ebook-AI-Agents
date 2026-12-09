import * as t from '@/lib/mail/template';
import type { EmailIdentity } from '@/lib/mail/template';
import { PUBLISHING_PLANS, PUBLISHING_STEPS, type PublishingPlanKey } from '@/lib/publishingPlans';

/**
 * Publishing proposal emails (one plan, or all three) on the shared branded layout.
 * Pure: the caller passes the identity (active advisor + live-chat number) and the resolved prices.
 */

const ASSURANCES = [
  '100% Ownership Rights and Copyright Control.',
  '100% Net Royalties Paid Directly to the Author.',
  '100% Complete Satisfaction of Editorial & Production Services.',
];

export interface PublishingProposalBase {
  identity: EmailIdentity;
  clientName: string;
  refId: string;
  priceVisible: boolean;
  customNotes?: string;
}

function stepsSection(): string {
  return t.steps('The 6-Step Publishing Process', PUBLISHING_STEPS.map((s) => ({ title: `${s.title}:`, desc: s.desc })));
}

function closing(identity: EmailIdentity, customNotes?: string): string {
  return [
    customNotes ? t.sectionBox('Project notes', t.paragraph(customNotes)) : '',
    t.highlightBox('You are backed by the following assurances', ASSURANCES),
    t.paragraph('If you have any questions or are ready to get started, feel free to reply directly to this email or call us anytime.'),
    t.callButton(identity),
    t.signature(identity),
  ].join('\n');
}

export interface SinglePlanProposalInput extends PublishingProposalBase {
  planType: PublishingPlanKey;
  price: string;
  discountLabel?: string;
}

export function renderPublishingSinglePlanEmail(p: SinglePlanProposalInput): string {
  const plan = PUBLISHING_PLANS[p.planType];
  return t.renderEmailShell({
    identity: p.identity,
    title: `Your ${plan.title} Proposal - ${t.EMAIL_COMPANY.displayName}`,
    previewLine: `Your official proposal for the ${plan.title}.`,
    footerRef: `Proposal Ref: #${p.refId}`,
    body: [
      t.greeting(p.clientName),
      t.paragraph(`It was a pleasure speaking with you regarding your manuscript. Based on our discussion, here is the official proposal for your ${plan.title}.`),
      stepsSection(),
      t.planCard({
        title: plan.title,
        badge: p.discountLabel || plan.singleBadge,
        price: p.priceVisible ? p.price : undefined,
        featuresTitle: 'Included Publishing Deliverables:',
        features: plan.features,
        featured: true,
      }),
      closing(p.identity, p.customNotes),
    ].join('\n'),
  });
}

export interface AllPlansProposalInput extends PublishingProposalBase {
  prices: Record<PublishingPlanKey, string>;
}

export function renderPublishingAllPlansEmail(p: AllPlansProposalInput): string {
  const price = (key: PublishingPlanKey) => (p.priceVisible ? p.prices[key] : undefined);
  const card = (key: PublishingPlanKey, extra: { badge?: string; featured?: boolean } = {}) =>
    t.planCard({ title: PUBLISHING_PLANS[key].title, price: price(key), priceNote: '(One-Time Fee)', features: PUBLISHING_PLANS[key].features, ...extra });
  return t.renderEmailShell({
    identity: p.identity,
    title: `Your Book Publishing Proposal - ${t.EMAIL_COMPANY.displayName}`,
    previewLine: 'Our step-by-step publishing process and the three publishing plans.',
    footerRef: `Proposal Ref: #${p.refId}`,
    body: [
      t.greeting(p.clientName),
      t.paragraph('It was truly a pleasure speaking with you and learning more about your book. For your better understanding, here is our step-by-step process and available publishing roadmaps:'),
      stepsSection(),
      t.heading('Select Your Publishing Plan'),
      card('global', { badge: 'Most popular & complete', featured: true }),
      card('nationwide'),
      card('kickstarter'),
      closing(p.identity, p.customNotes),
    ].join('\n'),
  });
}
