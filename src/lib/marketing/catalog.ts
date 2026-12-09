import { CUSTOMIZED_PLANS } from './customizedPlans';
import { LEGACY_BUNDLES } from './legacyBundles';
import type { MarketingCatalog, MarketingPlanDefinition, MarketingTierKey } from './types';

/**
 * THE switch: the plans sold today. To bring the old bundles back, set this to LEGACY_BUNDLES, deploy, then run
 * scripts/sync_elevenlabs_marketing_catalog.ts.
 */
export const ACTIVE_CATALOG: MarketingCatalog = CUSTOMIZED_PLANS;

const CATALOGS = [CUSTOMIZED_PLANS, LEGACY_BUNDLES];

/** Every plan ever sold, so an older quote can still be named, emailed and honored. */
export const ALL_PLANS = Object.assign({}, ...CATALOGS.map((c) => c.plans)) as Record<MarketingTierKey, MarketingPlanDefinition>;

const ALL_SIGNALS = Object.assign({}, ...CATALOGS.map((c) => c.signals)) as Required<MarketingCatalog>['signals'];

export const activeKeys = () => ACTIVE_CATALOG.keys;
export const entryPlan = () => ALL_PLANS[ACTIVE_CATALOG.keys[0]];

/** "Name: price" for every live plan. */
export const activePriceList = () => activeKeys().map((k) => `${ALL_PLANS[k].name}: ${ALL_PLANS[k].priceLabel}`).join('; ');

export const activeSummaries = () => activeKeys().map((k, i) => `${i + 1}. ${ACTIVE_CATALOG.signals[k]!.summary}`).join('\n');

/** The live plan the words point at (largest first), or null. */
export function planFromKeywords(text: string): MarketingTierKey | null {
  return [...activeKeys()].reverse().find((k) => ACTIVE_CATALOG.signals[k]!.keywords.test(text)) ?? null;
}

/** The largest live plan the budget covers; the entry plan when it covers none. */
export function planForBudget(budget: number | null | undefined): MarketingTierKey | null {
  if (budget == null) return null;
  return [...activeKeys()].reverse().find((k) => ALL_PLANS[k].minPrice <= budget) ?? activeKeys()[0];
}

function lastIndexOf(text: string, re: RegExp): number {
  let last = -1;
  for (const m of text.matchAll(re)) last = m.index ?? last;
  return last;
}

/** The plan whose price was quoted LAST in the text (any plan ever sold). */
export function planFromQuote(text: string): MarketingTierKey | null {
  const hits = (Object.keys(ALL_SIGNALS) as MarketingTierKey[])
    .map((k) => ({ k, at: lastIndexOf(text, ALL_SIGNALS[k]!.quoted) }))
    .filter((h) => h.at >= 0);
  return hits.sort((a, b) => b.at - a.at)[0]?.k ?? null;
}

/**
 * The 2-month plan costs the same as the Kickstarter publishing plan ($699), so a price quoted for marketing is
 * removed before looking for a publishing quote. Text that names Kickstarter is left alone.
 */
export function withoutMarketingQuotes(text: string): string {
  if (/kick\s*start/i.test(text)) return text;
  return activeKeys().reduce((out, k) => out.replace(ACTIVE_CATALOG.signals[k]!.quoted, ' '), text);
}
