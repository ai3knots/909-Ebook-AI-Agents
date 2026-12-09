import { ACTIVE_CATALOG, ALL_PLANS, activeKeys } from './catalog';
import type { MarketingTierKey } from './types';

function planSection(key: MarketingTierKey): string {
  const plan = ALL_PLANS[key];
  const bullets = plan.features
    .map((f) => (f.description ? `- **${f.title}**: ${f.description}\n  - *Outcome*: ${f.outcome}` : `- ${f.title}`))
    .join('\n');
  return `## ${plan.name}: ${plan.priceLabel}\n**Publishing**: ${plan.complimentaryNote}\n\n${bullets}`;
}

function faq(): string {
  const which = activeKeys().map((k) => `- **${ALL_PLANS[k].name} (${ALL_PLANS[k].priceLabel})**`).join('\n');
  return `# Frequently Asked Questions (answer in 1 to 3 short spoken sentences)

## Which plan fits which author?
${which}
Recommend by budget and how long they want promotion to run.

## Publishing
${ACTIVE_CATALOG.publishingRule}

## Rights and honesty
- Authors keep 100% copyright and 100% of net royalties.
- ${ACTIVE_CATALOG.neverPromise}
- If the author has no remaining questions and wants to proceed, connect them to the live specialist. Never offer a contract proactively.`;
}

export function buildMarketingKnowledgeBaseMarkdown(): string {
  const sections = activeKeys().map(planSection).join('\n\n---\n\n');
  return `# Marketing And Publishing House LLC: Official Marketing Plans\n\n${sections}\n\n---\n\n${faq()}`;
}
