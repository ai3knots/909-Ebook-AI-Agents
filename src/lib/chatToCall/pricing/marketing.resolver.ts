import { activeKeys, planForBudget, planFromKeywords, planFromQuote } from '@/lib/marketing/catalog';
import { combinedHandoverNote, needsPublishingToo } from '@/lib/marketing/combinedNeed';
import { MARKETING_PLANS, calculateMarketingBundleSummary, type MarketingTierKey } from '@/lib/marketingPlansConfig';
import type { PricingContinuityResult } from '../types';
import { appendDepositNote } from './cues';

const BUDGET_CUE_RE = /\b(budget|have|afford|spend|after (?:my )?bills|only|about|around|up to|max(?:imum)?)\b/i;

/** Smallest dollar budget the AUTHOR stated (e.g. "About $300 after my bills"); null when none. */
export function parseAuthorBudget(fullChatText: string): number | null {
  const amounts = fullChatText
    .split('\n')
    .filter((line) => /^\s*author\b/i.test(line) && BUDGET_CUE_RE.test(line))
    .flatMap((line) => [...line.matchAll(/\$\s?(\d[\d,]*)/g)].map((m) => Number(m[1].replace(/,/g, ''))))
    .filter((n) => Number.isFinite(n) && n > 0);
  return amounts.length ? Math.min(...amounts) : null;
}

/** Never hand over a live plan above what the author said they can spend. */
function capToBudget(tier: MarketingTierKey, budget: number | null): MarketingTierKey {
  if (budget === null || budget >= MARKETING_PLANS[tier].minPrice) return tier;
  return planForBudget(budget) ?? tier;
}

export function detectMarketingTier(fullChatText: string): MarketingTierKey {
  // A price actually quoted in chat is the strongest signal, including an older bundle: that quote is honored.
  const quoted = planFromQuote(fullChatText);
  if (quoted && !activeKeys().includes(quoted)) return quoted;
  const budget = parseAuthorBudget(fullChatText);
  const tier = quoted ?? planFromKeywords(fullChatText) ?? planForBudget(budget) ?? activeKeys()[0];
  return capToBudget(tier, budget);
}

/** Resolves continuity pricing and plan notes for Marketing / Distribution calls. */
export function resolveMarketingContinuity(
  fullChatText: string,
  hasDeposit: boolean,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  const tier = detectMarketingTier(fullChatText);
  const includePublishing = needsPublishingToo(fullChatText);
  const summary = calculateMarketingBundleSummary({ tier, includePublishing });
  const older = activeKeys().includes(tier) ? '' : ' This older price was quoted in the chat: honor it for this author only. It was only quoted, so never call it agreed or a courtesy rate, and promise nothing free with it unless listed below.';
  const both = includePublishing ? `\n${combinedHandoverNote(fullChatText)}` : '';
  const note = `MARKETING TRACK (${tier.toUpperCase()}):${older} Quote exact plan pricing and publishing status below:\n${summary.formattedBreakdown}${both}`;

  return {
    discountGivenInChat: false,
    quotedPlanName: summary.planName,
    quotedPlanPrice: summary.priceLabel,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage:
      overrideRecommendedPackage || `${summary.planName} (${summary.priceLabel})${includePublishing ? ' + a separate publishing plan' : ''}`,
    serviceTrack: 'marketing',
  };
}
