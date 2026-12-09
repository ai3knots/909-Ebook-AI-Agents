import {
  calculateCombinedBundleQuote,
  extractWordAndPageCounts,
  type GhostwritingTierKey,
  type PublishingTierKey,
} from '@/lib/audiobookPricing';
import type { PricingContinuityResult } from '../types';
import { appendDepositNote, GHOSTWRITING_CUE_REGEX } from './cues';
import { scanPublishingMentions } from './publishingMentions';

function detectAudiobookNarration(fullChatText: string): 'human' | 'ai' | null {
  if (/\b(human\s*narrat\w*|human\s*voice|human\s*record\w*|real\s*narrator|studio\s*narrator)\b/i.test(fullChatText)) {
    return 'human';
  }
  if (/\b(ai\s*(?:generated|narrat\w*|record\w*|voice))\b/i.test(fullChatText)) {
    return 'ai';
  }
  return null;
}

/**
 * Bundle totals like "$1,499 to $1,599" (Nationwide + AI audiobook) share numbers with ghostwriting prices ($1,499);
 * ghostwriting is quoted as a single amount, so price ranges never count as a ghostwriting cue.
 */
function stripPriceRanges(text: string): string {
  return text.replace(/\$\s?[\d,]+\s*(?:-|–|—|to)\s*\$?\s?[\d,]+/gi, ' ');
}

/** The chat's own "Amazon only, or multiple platforms?" question must never count as an "Amazon only" answer. */
const PLATFORM_QUESTION_REGEX = /amazon only,? or (?:on )?multiple platforms/gi;

/**
 * The publishing plan the chat ADVISOR actually named or priced wins (e.g. "Nationwide at $999");
 * only without one do loose words like "worldwide" or "Amazon only" decide.
 */
function detectPublishingTier(fullChatText: string): PublishingTierKey {
  const said = scanPublishingMentions(fullChatText);
  const tier = said.discount?.tier || said.plan?.tier;
  if (tier) return tier;
  const text = fullChatText.replace(PLATFORM_QUESTION_REGEX, ' ');
  if (/\b(global|worldwide|international)\b/i.test(text)) return 'global';
  if (/\b(kickstarter|amazon\s*only)\b/i.test(text)) return 'kickstarter';
  return 'nationwide';
}

function detectGhostwritingTier(fullChatText: string): GhostwritingTierKey {
  if (/\b(global|worldwide|international)\b/i.test(fullChatText)) return 'global';
  if (/\bnationwide\b/i.test(fullChatText)) return 'nationwide';
  return 'amazon';
}

/** Resolves standalone and multi-service Audiobook bundle pricing continuity. */
export function resolveAudiobookContinuity(
  fullChatText: string,
  hasDeposit: boolean,
  overrideRecommendedPackage?: string
): PricingContinuityResult {
  const narrationType = detectAudiobookNarration(fullChatText);

  if (!narrationType) {
    return {
      discountGivenInChat: false,
      quotedPlanName: 'Audiobook Production Package (Human Narrated or AI Generated)',
      quotedPlanPrice: '$500 to $900 (AI) / Words x $0.10-$0.30 (Human)',
      chatPricingContinuityNote: appendDepositNote(
        'AUDIOBOOK TRACK: Confirm word/page count and Human Narrated ((No. of words) x $0.10-$0.30, includes Complimentary Book Publishing when bundled) vs AI Generated (100-300p: $500-$600, 300-500p: $700-$900), and sum any combined services into one clear Overall Payment Total.',
        hasDeposit
      ),
      resolvedPackage: overrideRecommendedPackage || 'Audiobook Production Package',
      serviceTrack: 'audiobook',
    };
  }

  const { wordCount, pageCount } = extractWordAndPageCounts(fullChatText);
  const bundle = calculateCombinedBundleQuote({
    narrationType,
    wordCount,
    pageCount,
    includePublishing: /\b(publish\w*|kickstarter|nationwide|global\s*publishing)\b/i.test(fullChatText),
    publishingTier: detectPublishingTier(fullChatText),
    includeGhostwriting: GHOSTWRITING_CUE_REGEX.test(stripPriceRanges(fullChatText)),
    ghostwritingTier: detectGhostwritingTier(fullChatText),
  });
  const quotedPlanName = bundle.items.map((i) => i.label.split(' (')[0]).join(' + ');
  const note = `AUDIOBOOK & BUNDLE TRACK (${narrationType.toUpperCase()}): Quote exact itemized services and summed overall payment below:\n${bundle.formattedBreakdown}`;

  return {
    discountGivenInChat: false,
    quotedPlanName,
    quotedPlanPrice: bundle.formattedTotal,
    chatPricingContinuityNote: appendDepositNote(note, hasDeposit),
    resolvedPackage: overrideRecommendedPackage || `${quotedPlanName} (${bundle.formattedTotal})`,
    serviceTrack: 'audiobook',
  };
}
