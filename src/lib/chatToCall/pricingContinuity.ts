import { withoutMarketingQuotes } from '@/lib/marketing/catalog';
import type { PricingContinuityResult } from './types';
import {
  AUDIOBOOK_CUE_REGEX,
  DEPOSIT_CUE_REGEX,
  EXPLICIT_PUB_PRICE_REGEX,
  GHOSTWRITING_CUE_REGEX,
  MARKETING_CUE_REGEX,
  stripMarketingStarterRange,
} from './pricing/cues';
import { resolveAudiobookContinuity } from './pricing/audiobook.resolver';
import { resolveGhostwritingContinuity } from './pricing/ghostwriting.resolver';
import { resolveMarketingContinuity } from './pricing/marketing.resolver';
import { resolvePublishingContinuity, resolveSmmContinuity } from './pricing/publishing.resolver';

/**
 * Pure entrypoint: inspects chat transcript/summary text so voice handoffs honor
 * the exact publishing, ghostwriting, audiobook, or marketing plan, service track,
 * and courtesy discount discussed in chat.
 */
export function analyzeChatPricingContinuity(
  fullChatTextRaw: string,
  isLiveChannel: boolean,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  const fullChatText = (fullChatTextRaw || '').toLowerCase();

  if (!isLiveChannel) {
    return resolveSmmContinuity(fullChatText, overrideRecommendedPackage);
  }

  const hasDeposit = DEPOSIT_CUE_REGEX.test(fullChatText);

  // Priority: Audiobook bundles -> Ghostwriting -> Marketing bundles -> Publishing-Only
  if (AUDIOBOOK_CUE_REGEX.test(fullChatText)) {
    return resolveAudiobookContinuity(fullChatText, hasDeposit, overrideRecommendedPackage);
  }
  if (GHOSTWRITING_CUE_REGEX.test(stripMarketingStarterRange(fullChatText))) {
    return resolveGhostwritingContinuity(fullChatText, hasDeposit, overrideRecommendedPackage);
  }
  if (!EXPLICIT_PUB_PRICE_REGEX.test(withoutMarketingQuotes(fullChatText)) && MARKETING_CUE_REGEX.test(fullChatText)) {
    return resolveMarketingContinuity(fullChatText, hasDeposit, overrideRecommendedPackage);
  }

  return resolvePublishingContinuity(fullChatText, hasDeposit, overrideRecommendedPackage);
}
