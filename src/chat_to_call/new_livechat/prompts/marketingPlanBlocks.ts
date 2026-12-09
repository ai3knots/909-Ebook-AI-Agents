import { ACTIVE_CATALOG, ALL_PLANS, activeKeys, activeSummaries } from '@/lib/marketing/catalog';
import type { MarketingTierKey } from '@/lib/marketing/types';

/** The live marketing plans as prompt text, so chat prompts never carry their own copy of plans or prices. */
const fullPlan = (key: MarketingTierKey) => {
  const plan = ALL_PLANS[key];
  return `**${plan.name}: ${plan.priceLabel}**\n${plan.features.map((f) => `- ${f.title}`).join('\n')}`;
};

export const MARKETING_PLANS_DETAIL = `${activeKeys().map(fullPlan).join('\n\n')}
- Publishing: ${ACTIVE_CATALOG.publishingRule}
- ${ACTIVE_CATALOG.neverPromise}`;

export const MARKETING_PLANS_SHORT = `${activeSummaries()}
- Publishing: ${ACTIVE_CATALOG.publishingRule}
- ${ACTIVE_CATALOG.neverPromise}`;
