import type { PricingContinuityResult } from '../types';
import { appendDepositNote, detectServiceTrack } from './cues';
import { scanPublishingMentions, type PublishingMentions } from './publishingMentions';

interface PublishingTierSpec {
  planName: string;
  shortLabel: string;
  standard: string;
  discounted: string;
}

const LIVE_PUBLISHING_TIERS = {
  global: {
    planName: 'Global Publishing Plan',
    shortLabel: 'Global Publishing Plan',
    standard: '$1,799',
    discounted: '$1,439',
  },
  nationwide: {
    planName: 'Nationwide Publishing Plan',
    shortLabel: 'Nationwide Plan',
    standard: '$999',
    discounted: '$799',
  },
  kickstarter: {
    planName: 'Kickstarter Publishing Plan',
    shortLabel: 'Kickstarter Plan',
    standard: '$699',
    discounted: '$559',
  },
} as const satisfies Record<string, PublishingTierSpec>;

function buildLiveDiscountResult(
  tier: PublishingTierSpec,
  fullChatText: string,
  hasDeposit: boolean
): PricingContinuityResult {
  const note = `Author was offered a 20% courtesy discount on the ${tier.shortLabel} at ${tier.discounted} (standard ${tier.standard}) in chat. You MUST honor this ${tier.discounted} rate immediately on the call—never quote ${tier.standard}!`;
  return {
    discountGivenInChat: true,
    quotedPlanName: tier.planName,
    quotedPlanPrice: tier.discounted,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage: `${tier.planName} (${tier.discounted} - 20% Courtesy Discount Applied in Chat)`,
    serviceTrack: detectServiceTrack(fullChatText, true),
  };
}

function buildLiveStandardResult(
  tier: PublishingTierSpec,
  fullChatText: string,
  hasDeposit: boolean,
  hasPublishingOnlyQuote: boolean,
  overrideRecommendedPackage?: string,
  customNote?: string
): PricingContinuityResult {
  const note =
    customNote ||
    `Author discussed the ${tier.shortLabel} (${tier.standard} standard). Present this plan at ${tier.standard}; if author hesitates, you may offer the 20% courtesy discount (${tier.discounted}).`;
  return {
    discountGivenInChat: false,
    quotedPlanName: tier.planName,
    quotedPlanPrice: tier.standard,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage: overrideRecommendedPackage || `${tier.planName} (${tier.standard})`,
    serviceTrack: detectServiceTrack(fullChatText, hasPublishingOnlyQuote),
  };
}

/** Resolves legacy SMM (Facebook/Instagram) continuity rates. */
export function resolveSmmContinuity(
  fullChatText: string,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  let quotedPlanName = 'Nation Wide Plan';
  let quotedPlanPrice = '$299';
  let resolvedPackage = overrideRecommendedPackage || 'Nation Wide Plan ($299)';

  if (fullChatText.includes('global')) {
    quotedPlanName = 'Global Publishing Plan';
    quotedPlanPrice = '$599';
    resolvedPackage = 'Global Publishing Plan ($599)';
  } else if (fullChatText.includes('kickstarter') || fullChatText.includes('amazon only')) {
    quotedPlanName = 'Kick start Plan';
    quotedPlanPrice = '$199';
    resolvedPackage = 'Kick start Plan ($199)';
  }

  return {
    discountGivenInChat: false,
    quotedPlanName,
    quotedPlanPrice,
    chatPricingContinuityNote: `Standard SMM rates apply: ${quotedPlanName} at ${quotedPlanPrice}.`,
    resolvedPackage,
    serviceTrack: detectServiceTrack(fullChatText, false),
  };
}

const NOTHING_AGREED =
  'No plan, price or discount was agreed in chat: NEVER say one was agreed, approved, locked in or confirmed in chat.';
const RANGE_NOTE =
  ' The chat only shared our general range of $399 to $2,999 per book; that range is NOT a quoted or agreed price.';
const DISCOUNT_WORDS_NOTE =
  ' The chat mentioned that a 20% courtesy discount can be approved, but gave no discounted figure.';

function buildCourtesyResult(fullChatText: string, hasDeposit: boolean): PricingContinuityResult {
  return {
    discountGivenInChat: true,
    quotedPlanName: 'Kickstarter Publishing Plan (Special Courtesy Rate)',
    quotedPlanPrice: '$399',
    chatPricingContinuityNote: appendDepositNote(
      'The chat advisor quoted the Kickstarter Publishing Plan at our special courtesy rate of $399. Honor this $399 rate on the call.',
      hasDeposit
    ),
    resolvedPackage: 'Kickstarter Publishing Plan ($399 - Special Courtesy Rate Quoted in Chat)',
    serviceTrack: detectServiceTrack(fullChatText, true),
  };
}

function contextNotes(m: PublishingMentions): string {
  return `${m.rangeShared ? RANGE_NOTE : ''}${m.discountMentioned ? DISCOUNT_WORDS_NOTE : ''}`;
}

/**
 * Resolves Live Chat Publishing-Only continuity from what the chat ADVISOR actually said
 * (see publishingMentions.ts): a discounted figure, a single-plan quote, a recommendation without a price, or nothing.
 */
export function resolvePublishingContinuity(
  fullChatText: string,
  hasDeposit: boolean,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  const m = scanPublishingMentions(fullChatText);
  if (m.discount?.courtesy) return buildCourtesyResult(fullChatText, hasDeposit);
  if (m.discount) return buildLiveDiscountResult(LIVE_PUBLISHING_TIERS[m.discount.tier], fullChatText, hasDeposit);

  if (m.plan) {
    const tier = LIVE_PUBLISHING_TIERS[m.plan.tier];
    const note = m.plan.pricedAtStandard
      ? `The chat advisor quoted the ${tier.shortLabel} at ${tier.standard} (standard). Present this plan at ${tier.standard}; if the author hesitates, you may offer the 20% courtesy discount (${tier.discounted}). No discount was given in chat.`
      : `The chat advisor recommended the ${tier.planName} but quoted NO price for it. Present it at its standard price of ${tier.standard}; if the author hesitates, you may offer the 20% courtesy discount (${tier.discounted}). ${NOTHING_AGREED}`;
    return buildLiveStandardResult(tier, fullChatText, hasDeposit, true, undefined, note + contextNotes(m));
  }

  return buildLiveStandardResult(
    LIVE_PUBLISHING_TIERS.nationwide,
    fullChatText,
    hasDeposit,
    false,
    overrideRecommendedPackage,
    `No specific plan or price was discussed in chat. Present standard Live Chat rates: Kickstarter $699, Nationwide $999, Global $1,799, and follow the standard discount progression if needed. ${NOTHING_AGREED}${contextNotes(m)}`
  );
}
