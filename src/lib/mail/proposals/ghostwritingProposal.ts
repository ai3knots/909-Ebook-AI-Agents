import * as t from '@/lib/mail/template';
import type { EmailIdentity } from '@/lib/mail/template';
import { GHOSTWRITING_PROCESS, buildGhostwritingFeatures, type GhostwritingTierConfig } from '@/lib/ghostwritingPlans';

/** Ghostwriting + Publishing proposal email on the shared branded layout. Pure: the caller passes the identity. */

const ASSURANCES = ['100% Ownership Rights and Control.', '100% Royalties Belonging To The Author.', 'Dedicated Project Manager.'];

export interface GhostwritingProposalInput {
  identity: EmailIdentity;
  clientName: string;
  refId: string;
  tier: GhostwritingTierConfig;
  price: number;
  priceVisible: boolean;
}

export function buildGhostwritingSubject(tier: GhostwritingTierConfig, clientName: string, refId: string): string {
  return `Your ${tier.planTitle} Proposal - ${clientName} [${refId}]`;
}

export function renderGhostwritingProposalEmail(p: GhostwritingProposalInput): string {
  return t.renderEmailShell({
    identity: p.identity,
    title: `Your Ghostwriting Plan Proposal - ${t.EMAIL_COMPANY.displayName}`,
    previewLine: `Your ${p.tier.planTitle}: from your ideas to a professionally published book.`,
    footerRef: `Proposal Ref: #${p.refId}`,
    body: [
      t.greeting(p.clientName),
      t.paragraph('We are excited to present our exclusive Ghostwriting & Publishing plan, designed to turn your ideas into a fully realized, professionally published book.'),
      t.steps('The Ghostwriting Process', GHOSTWRITING_PROCESS.map((s) => ({ title: `${s.step}:`, desc: s.description }))),
      t.heading('Your Custom Ghostwriting Plan'),
      t.planCard({
        title: p.tier.planTitle,
        badge: 'Complete book creation',
        price: p.priceVisible ? `$${p.price.toLocaleString('en-US')}` : undefined,
        priceNote: '(One-Time Fee)',
        features: buildGhostwritingFeatures(p.tier.platformFeature),
        featured: true,
      }),
      t.highlightBox('You are backed by the following assurances', ASSURANCES),
      t.paragraph("If you have any questions, I would be happy to assist you further. Let's make your story come alive!"),
      t.callButton(p.identity),
      t.signature(p.identity),
    ].join('\n'),
  });
}
