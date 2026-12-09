import type { MarketingSubMode } from './marketingHelpers';

/**
 * Call-first rules for the Marketing track (the same AI call as publishing):
 *   1. Offer the call BEFORE any price is pitched.
 *   2. If the visitor declines the call, keep chatting (one detail per turn), softly ask for email,
 *      and only reveal the matched bundle price once email is captured or they ask for it again.
 */

/** Minimal slice of the session state these directives need (structurally satisfied by the analyzer output). */
export interface MarketingCallFirstInput {
  lastHumanText: string;
  hasPhone: boolean;
  hasEmail: boolean;
  contactAskTurnCount?: number;
  contactExplicitlyRefused?: boolean;
  lastTurnDeclinedCall?: boolean;
  priceAskCount: number;
  userInsistingOnPrice: boolean;
  marketingPriceAlreadyShared: boolean;
  marketingSubMode: MarketingSubMode;
  marketingDiscoveryComplete: boolean;
  nextMissingMarketingQuestion: string;
  mktAudienceAnswered: boolean;
}

const PRICE_WORDS_REGEX =
  /\b(price|prices|pricing|cost|costs|quote|how much|rates?|fees?|charge|packages?|bundles?|tiers?|plans?)\b/i;

/** True once Alex already asked for contact / a call at least once AND the visitor pushed back on it. */
export function isMarketingCallDeclined(s: MarketingCallFirstInput): boolean {
  const callAlreadyOffered = (s.contactAskTurnCount ?? 0) >= 1;
  return callAlreadyOffered && Boolean(s.contactExplicitlyRefused || s.lastTurnDeclinedCall);
}

/** The visitor has earned the price once we have an email or phone number. */
export function visitorEarnedMarketingPrice(s: MarketingCallFirstInput): boolean {
  return s.hasPhone || s.hasEmail;
}

function pickNextDetailQuestion(s: MarketingCallFirstInput): string {
  if (s.marketingSubMode === 'PUBLISHING_AND_MARKETING' && !s.marketingDiscoveryComplete) {
    return s.nextMissingMarketingQuestion;
  }
  return s.mktAudienceAnswered
    ? 'Is there a launch date or timeline you have in mind for your marketing campaign, or have you already tried any marketing so far?'
    : 'Who are your ideal readers, so I can point you toward the right marketing approach?';
}

/** Offers a call with ZERO dollar figures (used before any price is pitched). */
export function buildMarketingCallOfferDirective(s: MarketingCallFirstInput, hook: string): string[] {
  const askedPrice = PRICE_WORDS_REGEX.test(s.lastHumanText);
  const alreadyInvited = (s.contactAskTurnCount ?? 0) >= 1;
  const bubble1 = askedPrice
    ? 'Explain warmly in 1-2 short sentences that our marketing bundles (2-month and 3-month customized campaigns) are tailored to their book and goals, and that you can match the right one on a quick call.'
    : 'Acknowledge their marketing goals and budget in ONE short, warm sentence. If their budget is modest, say only that you can shape the right starting option around it.';
  const bubble2Intro = alreadyInvited
    ? 'Invite them to the call again in clearly different wording from your earlier invitation'
    : 'Invite them on a quick call';
  const trigger = askedPrice
    ? `The visitor asked about pricing ("${s.lastHumanText}") before sharing any contact details`
    : 'Marketing goals and budget are captured but no phone or email is on file yet';

  return [
    `- MARKETING CALL-FIRST DIRECTIVE (OFFER THE CALL BEFORE ANY PRICE — CALL FIRST): ${trigger}! STRICT IRON BAN: ZERO dollar figures, tier prices, "$100 down" or payment-plan claims in this turn (the only allowed dollar mention is the "Complimentary ($0) publishing" note when the hook below asks for it), and NEVER dump a full plan breakdown.
  • Bubble 1: ${bubble1}
  • Bubble 2: ${bubble2Intro}. ${hook}`,
  ];
}

/** Keeps the lead warm in chat after a declined call: one detail question per turn + a soft email invitation. */
export function buildMarketingDeclinedDirective(s: MarketingCallFirstInput): string[] {
  const askedPrice = PRICE_WORDS_REGEX.test(s.lastHumanText);
  const priceBan = s.marketingPriceAlreadyShared
    ? 'the bundle price was already shared, so do NOT re-pitch the breakdown'
    : 'ZERO dollar figures until they share their email or ask for the price again';
  const emailLine = s.hasEmail
    ? 'Their email is already on file, so do NOT ask for it again.'
    : 'After the question, add ONE gentle sentence inviting them to share their best email (phone is optional) whenever they are comfortable so you can follow up — vary the wording each time and NEVER offer to "email a proposal".';
  const reassurance = askedPrice
    ? ', and say our bundles are tailored to their book and goals so the exact investment is matched once we know a little more'
    : '';

  return [
    `- MARKETING CALL DECLINED — KEEP CHATTING & GRAB THE LEAD DIRECTIVE: The visitor preferred not to hop on a call ("${s.lastHumanText}")${askedPrice ? ' and asked about pricing' : ''}! STRICT IRON BAN: NEVER mention the Kickstarter, Nationwide or Global Publishing Plans, NEVER repeat the call ask back-to-back, and ${priceBan}.
  • Bubble 1: Reassure them warmly in 1 short sentence that we can go through everything right here in chat${reassurance}.
  • Bubble 2: Ask ONLY this ONE question: "${pickNextDetailQuestion(s)}" ${emailLine}`,
  ];
}
