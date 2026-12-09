import type { PricingContinuityResult } from '../types';
import { appendDepositNote } from './cues';

interface GhostwritingTierSpec {
  planName: string;
  shortLabel: string;
  standard: string;
  courtesy: string;
}

const GHOSTWRITING_TIERS = {
  global: {
    planName: 'Global Ghostwriting + Publishing Plan',
    shortLabel: 'Global Ghostwriting + Publishing',
    standard: '$1,899',
    courtesy: '$1,499',
  },
  nationwide: {
    planName: 'Nationwide Ghostwriting + Publishing Plan',
    shortLabel: 'Nationwide Ghostwriting + Publishing',
    standard: '$1,499',
    courtesy: '$1,299',
  },
  amazon: {
    planName: 'Ghostwriting + Amazon Publishing Plan',
    shortLabel: 'Amazon Ghostwriting + Publishing',
    standard: '$1,099',
    courtesy: '$999',
  },
} as const satisfies Record<string, GhostwritingTierSpec>;

function buildCourtesyResult(tier: GhostwritingTierSpec, hasDeposit: boolean): PricingContinuityResult {
  const note = `Author was offered the Final Courtesy rate on ${tier.shortLabel} at ${tier.courtesy} (standard ${tier.standard}) in chat. You MUST honor ${tier.courtesy} immediately on the call—never quote ${tier.standard}!`;
  return {
    discountGivenInChat: true,
    quotedPlanName: tier.planName,
    quotedPlanPrice: tier.courtesy,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage: `${tier.planName} (${tier.courtesy} - Final Courtesy Applied in Chat)`,
    serviceTrack: 'ghostwriting',
  };
}

function buildStandardResult(
  tier: GhostwritingTierSpec,
  hasDeposit: boolean,
  overrideRecommendedPackage?: string,
  customNote?: string
): PricingContinuityResult {
  const note =
    customNote ||
    `Ghostwriting + Publishing track: Author discussed ${tier.shortLabel} (${tier.standard} standard). Present at ${tier.standard}; if author objects, you may offer Final Courtesy at ${tier.courtesy}.`;
  return {
    discountGivenInChat: false,
    quotedPlanName: tier.planName,
    quotedPlanPrice: tier.standard,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage: overrideRecommendedPackage || `${tier.planName} (${tier.standard})`,
    serviceTrack: 'ghostwriting',
  };
}

/** Resolves continuity pricing and Final Courtesy honoring for Ghostwriting calls. */
export function resolveGhostwritingContinuity(
  fullChatText: string,
  hasDeposit: boolean,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  const hasCourtesy = /courtesy|discount|special rate|reduced/i.test(fullChatText);
  const has1899 = /\$1,?899\b|1899 dollars/i.test(fullChatText);
  const has1499 = /\$1,?499\b|1499 dollars/i.test(fullChatText);
  const has1299 = /\$1,?299\b|1299 dollars/i.test(fullChatText);
  const has1099 = /\$1,?099\b|1099 dollars/i.test(fullChatText);
  const has999 = /\$999\b|999 dollars/i.test(fullChatText);
  const mentionsGlobal = /\b(global|worldwide|international)\b/i.test(fullChatText);
  const mentionsNationwide = /\bnationwide\b/i.test(fullChatText);

  if (mentionsGlobal && (has1499 || (has1899 && hasCourtesy) || hasCourtesy)) {
    return buildCourtesyResult(GHOSTWRITING_TIERS.global, hasDeposit);
  }
  if (has1299 || (mentionsNationwide && hasCourtesy)) {
    return buildCourtesyResult(GHOSTWRITING_TIERS.nationwide, hasDeposit);
  }
  if (has999 && (hasCourtesy || (!has1099 && !has1499 && !has1899))) {
    return buildCourtesyResult(GHOSTWRITING_TIERS.amazon, hasDeposit);
  }
  if (has1899 || mentionsGlobal) {
    return buildStandardResult(GHOSTWRITING_TIERS.global, hasDeposit, overrideRecommendedPackage);
  }
  if (has1499 || mentionsNationwide) {
    return buildStandardResult(GHOSTWRITING_TIERS.nationwide, hasDeposit, overrideRecommendedPackage);
  }
  if (has1099) {
    return buildStandardResult(
      GHOSTWRITING_TIERS.amazon,
      hasDeposit,
      overrideRecommendedPackage,
      'Ghostwriting + Publishing track: Author was quoted Amazon Ghostwriting + Publishing ($1,099 standard). Present at $1,099; if author objects, you may offer Final Courtesy at $999.'
    );
  }

  return buildStandardResult(
    GHOSTWRITING_TIERS.amazon,
    hasDeposit,
    overrideRecommendedPackage,
    'Ghostwriting + Publishing track. Pricing was not specifically quoted in chat yet. Present standard Ghostwriting + Publishing rates: Amazon $1,099, Nationwide $1,499, Global $1,899. Offer Final Courtesy ($999 / $1,299 / $1,499) ONLY if the author objects.'
  );
}
