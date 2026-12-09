import { ALL_PLANS, activeKeys } from './marketing/catalog';
import type { MarketingTierKey } from './marketing/types';

/** Public entry point for marketing plans. The live set is chosen in marketing/catalog.ts. */
export type { MarketingTierKey, MarketingFeatureItem, MarketingPlanDefinition } from './marketing/types';
export { buildMarketingKnowledgeBaseMarkdown } from './marketing/knowledgeBase';

/** Every plan by key, including ones no longer sold (for older quotes). */
export const MARKETING_PLANS = ALL_PLANS;

/** The plans sold today, smallest first. */
export const MARKETING_PLANS_LIST = activeKeys().map((k) => ALL_PLANS[k]);

export function calculateMarketingBundleSummary(params: { tier: MarketingTierKey; includePublishing?: boolean }) {
  const plan = ALL_PLANS[params.tier];
  const pubIncluded = Boolean(params.includePublishing);
  const complimentaryApplied = pubIncluded && plan.complimentaryPublishing;
  const lines = [`• ${plan.name}: ${plan.priceLabel}`];
  if (complimentaryApplied) lines.push('• Book Publishing (Basic / Nationwide / Global): $0 (Complimentary)');
  else if (pubIncluded && plan.id === 'starter') lines.push('• Book Publishing & Marketing Foundation: Included in Starter Bundle');
  else if (pubIncluded) lines.push('• Book Publishing: NOT included, priced separately as a publishing plan');
  lines.push(`• Marketing Total: ${plan.priceLabel}`);

  return {
    tier: plan.id,
    planName: plan.name,
    priceLabel: plan.priceLabel,
    minPrice: plan.minPrice,
    maxPrice: plan.maxPrice,
    complimentaryPublishingApplied: complimentaryApplied,
    formattedBreakdown: lines.join('\n'),
  };
}
