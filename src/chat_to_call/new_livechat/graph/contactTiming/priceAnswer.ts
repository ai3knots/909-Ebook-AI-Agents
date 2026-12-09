import type { SessionStateAnalysis } from '../sessionAnalyzer';
import { getSpecificPlanStandardPrice } from '../contactHooks';
import { activeKeys, activePriceList, entryPlan, ALL_PLANS } from '@/lib/marketing/catalog';
import { MARKETING_PLANS } from '@/lib/marketingPlansConfig';
import { PUBLISHING_PRICE_LINE } from '@/lib/marketing/combinedNeed';

/**
 * Chat pricing policy, one place for every path:
 * 1. never offer a price nobody asked for;
 * 2. a price question gets the range (and a call invite);
 * 3. on the third price question, the standard price. Never a discount, and never a price for contact details.
 */
export const STANDARD_PRICE_ON_ASK = 3;

export const wantsStandardPrice = (s: SessionStateAnalysis) => s.priceAskCount >= STANDARD_PRICE_ON_ASK;

export const PUBLISHING_RANGE = '$399 to $2,999 per book';

/** "$699 to $1,199" from the live marketing plans. */
export function marketingRange(): string {
  const prices = activeKeys().map((k) => ALL_PLANS[k]);
  return `${prices[0].priceLabel} to ${prices[prices.length - 1].priceLabel}`;
}

/** The range this author is given, or null where the track has none. */
export function priceRangeFor(s: SessionStateAnalysis): string | null {
  if (s.isGhostwritingFlow || s.isAudiobookFlow) return null;
  if (!s.isMarketingFlow) return PUBLISHING_RANGE;
  const marketing = `${marketingRange()} for our customized marketing plans`;
  return s.marketingSubMode === 'PUBLISHING_AND_MARKETING' ? `${marketing}, with publishing separate at ${PUBLISHING_RANGE}` : marketing;
}

/** The sentence the code adds when the model left the range out. */
export function rangeLineFor(s: SessionStateAnalysis): string | null {
  const range = priceRangeFor(s);
  if (!range) return null;
  return s.isMarketingFlow ? `Our pricing ranges from ${range}.` : `Our publishing plans range from ${range}, depending on where you want your book and what it needs.`;
}

export const owesPriceRange = (s: SessionStateAnalysis) => !wantsStandardPrice(s) && priceRangeFor(s) !== null;

function marketingStandard(s: SessionStateAnalysis): string {
  const pick = MARKETING_PLANS[s.matchedMarketingTier ?? entryPlan().id];
  const publishing = s.marketingSubMode === 'PUBLISHING_AND_MARKETING' ? ` Publishing is separate: also give the matching publishing price (${PUBLISHING_PRICE_LINE}) and the total of both.` : ' Book publishing is not included.';
  return `"${pick.name}" at ${pick.priceLabel}, and the other option in half a sentence (${activePriceList()}).${publishing}`;
}

/** What "the standard price" means for this author. */
export function standardPriceFor(s: SessionStateAnalysis): string {
  if (s.isMarketingFlow) return marketingStandard(s);
  if (s.isAudiobookFlow) {
    return s.audiobookBundleQuote
      ? `exactly this calculation:\n${s.audiobookBundleQuote.formattedBreakdown}`
      : 'human narrated $0.10 to $0.30 per word; AI generated $500-$600 (100-300 pages) or $700-$900 (300-500 pages)';
  }
  if (s.isGhostwritingFlow) return 'Ghostwriting + Publishing per book: Amazon $1,099, Nationwide $1,499, Global $1,899 (quote the recommended one if there is one)';
  if (s.specificPlanSuggested) return `the ${s.specificPlanSuggested} at ${getSpecificPlanStandardPrice(s.specificPlanSuggested)} one-time per book`;
  return 'Kickstarter $699 (Amazon only), Nationwide $999, Global $1,799, one-time per book (quote the one that fits them)';
}

/** One line telling Alex how to answer this price question. */
export function priceAnswerRule(s: SessionStateAnalysis): string {
  if (wantsStandardPrice(s)) {
    return `They have asked the price ${s.priceAskCount} times: give the standard price now, ${standardPriceFor(s)}. Standard price only: no discount, courtesy rate, deposit or installment.`;
  }
  const range = priceRangeFor(s);
  if (!range) return 'Say in one sentence the exact figure depends on their project and is best gone over together on a quick call. No figure.';
  const again = s.priceAskCount >= 2 ? ' They asked again: give the range again in fresh words and add that the exact figure for their plan is gone over on a quick call.' : '';
  return `Answer with our range: "${range}". One plain sentence, no exact plan price.${again}`;
}
