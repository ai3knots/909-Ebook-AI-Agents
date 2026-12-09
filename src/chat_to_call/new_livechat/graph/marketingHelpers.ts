import { ACTIVE_CATALOG, activePriceList, activeSummaries, entryPlan, planForBudget, planFromKeywords, planFromQuote } from '@/lib/marketing/catalog';
import {
  calculateMarketingBundleSummary,
  MARKETING_PLANS,
  type MarketingTierKey,
} from '@/lib/marketingPlansConfig';
import type { LiveChatServiceTrack } from './ghostwritingHelpers';
import {
  buildMarketingCallOfferDirective,
  buildMarketingDeclinedDirective,
  isMarketingCallDeclined,
  visitorEarnedMarketingPrice,
} from './marketingCallFirst';

export type MarketingSubMode = 'PUBLISHING_AND_MARKETING' | 'ALREADY_PUBLISHED_MARKETING';

export interface MarketingStateAnalysis {
  isMarketingBundleCue: boolean;
  isMarketingFlow: boolean;
  marketingSubMode: MarketingSubMode;
  matchedMarketingTier: MarketingTierKey | null;
  wantsPublishingIncluded: boolean;
  marketingPriceAlreadyShared: boolean;
  marketingDiscoveryComplete: boolean;
  marketingBundleSummary: ReturnType<typeof calculateMarketingBundleSummary> | null;
  nextMissingMarketingQuestion: string;
}

const MARKETING_BUNDLE_CUE_REGEX =
  /\b(marketing\s*(?:plan|plans|bundle|bundles|package|packages|campaign)|marke?t[a-z]{0,4}ing\s+and\s+publ?i?sh\w*(?:\s+of\s+book)?|publ?i?sh\w*\s+and\s+marke?t[a-z]{0,4}ing|customi[sz]ed\s*marketing|(?:2|3|two|three)[\s-]*months?\s*marketing|starter\s*(?:bundle|marketing)|silver\s*(?:marketing|bundle|plan)|gold\s*(?:marketing|bundle|plan)|book\s*publ?i?sh\w*\s*\+\s*marketing|google\s*knowledge\s*panel|amazon\s*bestseller|best\s*seller\s*tag|video\s*trailer|500\s*news|fox\s*news|ny\s*times|press\s*release|pr\s*campaign)\b/i;

function resolveNextMarketingQuestion(opts: {
  needsPublishedVsNewBookClarification?: boolean;
  marketingSubMode: MarketingSubMode;
  genreAnswered?: boolean;
  combinedStageKnown: boolean;
  isIdeaOrNotStarted?: boolean;
  pagesAnswered?: boolean;
  mktBookPlatformAnswered: boolean;
  mktGoalAnswered: boolean;
  mktBudgetAnswered?: boolean;
}): string {
  if (opts.needsPublishedVsNewBookClarification) {
    return 'Is this for a brand new unpublished book you want to publish and market, or for marketing an already-published book?';
  }
  if (opts.marketingSubMode === 'PUBLISHING_AND_MARKETING') {
    if (!opts.genreAnswered) {
      return 'What genre or topic is your book in?';
    }
    if (!opts.combinedStageKnown) {
      return 'Is your manuscript finished, still in progress, or still at the idea stage?';
    }
    if (!opts.isIdeaOrNotStarted && !opts.pagesAnswered) {
      return 'Roughly how many pages is your manuscript?';
    }
    return 'What is your name, best email and phone number, so we can walk you through the publishing and marketing details on a quick call?';
  }
  if (!opts.mktBookPlatformAnswered) {
    return 'Tell me a bit about your book - what is its title or genre, and which platform(s) is it currently published on?';
  }
  if (!opts.mktGoalAnswered) {
    return 'What are your main marketing goals for your book right now (for example: building visibility, boosting sales, reviews, or author branding)?';
  }
  if (!opts.mktBudgetAnswered) {
    return 'To match the right marketing campaign to your goals, what approximate budget range do you have in mind for marketing?';
  }
  return 'What is your best email and phone number, so we can connect on a quick call?';
}

export function analyzeMarketingState(opts: {
  allHumanText: string;
  allAIText: string;
  isMarketingOrDistributionFlow: boolean;
  isAudiobookFlow: boolean;
  mktBookPlatformAnswered: boolean;
  mktGoalAnswered: boolean;
  mktBudgetAnswered?: boolean;
  mktBudgetAmount?: number | null;
  mktAudienceAnswered: boolean;
  mktPlatformExpandAnswered: boolean;
  isFirstTimeAuthor?: boolean;
  userConfirmedAlreadyPublished?: boolean;
  userSpecifiedNewBook?: boolean;
  needsPublishedVsNewBookClarification?: boolean;
  genreAnswered?: boolean;
  pagesAnswered?: boolean;
  manuscriptCompletedOrWriting?: boolean;
  editingCoverAnswered?: boolean;
  isIdeaOrNotStarted?: boolean;
  llmServiceTrack?: LiveChatServiceTrack | null;
}): MarketingStateAnalysis {
  const { allHumanText, allAIText } = opts;
  const isMarketingBundleCue = MARKETING_BUNDLE_CUE_REGEX.test(allHumanText);

  const isMarketingFlow =
    opts.llmServiceTrack === 'MARKETING_DISTRIBUTION'
      ? true
      : opts.llmServiceTrack === 'AUDIOBOOK' ||
          opts.llmServiceTrack === 'GHOSTWRITING' ||
          opts.llmServiceTrack === 'PUBLISHING' ||
          opts.isAudiobookFlow
        ? false
        : opts.isMarketingOrDistributionFlow || isMarketingBundleCue;

  const matchedMarketingTier = planFromKeywords(allHumanText) || planForBudget(opts.mktBudgetAmount);
  const wantsPublishingIncluded = /\b(publ?i?sh\w*|looking\s*to\s*publish\s*too|basic|nationwide|global|15\s*platforms)\b/i.test(
    allHumanText
  );

  const marketingSubMode: MarketingSubMode =
    (opts.isFirstTimeAuthor && !opts.userConfirmedAlreadyPublished) ||
    opts.userSpecifiedNewBook ||
    (wantsPublishingIncluded && !opts.userConfirmedAlreadyPublished && !opts.mktBookPlatformAnswered)
      ? 'PUBLISHING_AND_MARKETING'
      : 'ALREADY_PUBLISHED_MARKETING';

  const marketingPriceAlreadyShared = planFromQuote(allAIText) !== null;

  const combinedStageKnown = Boolean(
    opts.manuscriptCompletedOrWriting || opts.pagesAnswered || opts.isIdeaOrNotStarted || opts.editingCoverAnswered
  );

  const marketingDiscoveryComplete =
    marketingSubMode === 'PUBLISHING_AND_MARKETING'
      ? Boolean(opts.genreAnswered && combinedStageKnown && (opts.isIdeaOrNotStarted || opts.pagesAnswered))
      : Boolean(opts.mktBookPlatformAnswered && opts.mktGoalAnswered && opts.mktBudgetAnswered);

  const nextMissingMarketingQuestion = resolveNextMarketingQuestion({
    needsPublishedVsNewBookClarification: opts.needsPublishedVsNewBookClarification,
    marketingSubMode,
    genreAnswered: opts.genreAnswered,
    combinedStageKnown,
    isIdeaOrNotStarted: opts.isIdeaOrNotStarted,
    pagesAnswered: opts.pagesAnswered,
    mktBookPlatformAnswered: opts.mktBookPlatformAnswered,
    mktGoalAnswered: opts.mktGoalAnswered,
    mktBudgetAnswered: opts.mktBudgetAnswered,
  });

  const marketingBundleSummary = matchedMarketingTier
    ? calculateMarketingBundleSummary({
        tier: matchedMarketingTier,
        includePublishing: wantsPublishingIncluded || marketingSubMode === 'PUBLISHING_AND_MARKETING',
      })
    : null;

  return {
    isMarketingBundleCue,
    isMarketingFlow,
    marketingSubMode,
    matchedMarketingTier,
    wantsPublishingIncluded: wantsPublishingIncluded || marketingSubMode === 'PUBLISHING_AND_MARKETING',
    marketingPriceAlreadyShared,
    marketingDiscoveryComplete,
    marketingBundleSummary,
    nextMissingMarketingQuestion,
  };
}

function formatPlanOverviewForPrompt(tier: MarketingTierKey | null, includePublishing: boolean): string {
  const rules = `${ACTIVE_CATALOG.publishingRule} ${ACTIVE_CATALOG.neverPromise}`;
  if (!tier) return `OFFICIAL MARKETING PLANS (SHARE ACCURATELY):\n${activeSummaries()}\n${rules}`;
  const summary = calculateMarketingBundleSummary({ tier, includePublishing });
  const highlights = MARKETING_PLANS[tier].features.map((f) => f.title).join('; ');
  return `MATCHED PLAN TO PRESENT:\n• Plan: ${summary.planName} (${summary.priceLabel})\n• Included: ${highlights}\n• ${rules}\n${summary.formattedBreakdown}`;
}

type MarketingDirectiveInput = MarketingStateAnalysis & {
  explicitAuthorName: string | null;
  hasPhone: boolean;
  hasEmail: boolean;
  genreAnswered?: boolean;
  pagesAnswered?: boolean;
  manuscriptCompletedOrWriting?: boolean;
  editingCoverAnswered?: boolean;
  isIdeaOrNotStarted?: boolean;
  mktBookPlatformAnswered: boolean;
  mktGoalAnswered: boolean;
  mktBudgetAnswered?: boolean;
  mktBudgetAmount?: number | null;
  mktAudienceAnswered: boolean;
  mktPlatformExpandAnswered: boolean;
  userExplicitlyAskingPricingOrBudget: boolean;
  userInsistingOnPrice: boolean;
  priceAskCount: number;
  lastHumanText: string;
  contactExplicitlyRefused?: boolean;
  lastTurnDeclinedCall?: boolean;
  contactAskTurnCount?: number;
};

function buildPublishingAndMarketingDirectives(s: MarketingDirectiveInput): string[] {
  const combinedStageKnown = Boolean(
    s.manuscriptCompletedOrWriting || s.pagesAnswered || s.isIdeaOrNotStarted || s.editingCoverAnswered
  );
  if (!s.genreAnswered) {
    const q1Text = combinedStageKnown
      ? 'Acknowledge their manuscript status warmly in 1 crisp sentence (reassuring them we handle both publishing and marketing together), then ask ONLY: "What genre or topic is your book in?"'
      : 'Confirm warmly in 1 brief sentence that we handle both full publishing and marketing together under one roof, then ask ONLY: "What genre or topic is your book in?"';
    return [
      `- PUBLISHING + MARKETING Q1 DIRECTIVE (UNPUBLISHED BOOK — PUBLISHING QUESTIONS FIRST WHILE ASSURING MARKETING; STRICT IRON BAN ON ASKING "CURRENTLY PUBLISHED ON" OR PITCHING MARKETING TIERS YET!): ${q1Text}`,
    ];
  }
  if (!combinedStageKnown) {
    return [
      '- PUBLISHING + MARKETING STAGE CHECK DIRECTIVE: Acknowledge their genre warmly in 1 crisp sentence and ask ONLY: "Is your manuscript finished, still in progress, or still at the idea stage?"',
    ];
  }
  if (!s.isIdeaOrNotStarted && !s.pagesAnswered) {
    return [
      '- PUBLISHING + MARKETING Q2 DIRECTIVE (MANUSCRIPT SCOPE — STRICT BAN ON ASKING "CURRENTLY PUBLISHED ON" OR MARKETING TIERS YET!): Acknowledge their book warmly in 1 crisp sentence and ask ONLY: "Roughly how many pages is your manuscript?"',
    ];
  }
  if (!s.isIdeaOrNotStarted && !s.editingCoverAnswered) {
    return [
      '- PUBLISHING + MARKETING EDITING CHECK DIRECTIVE: Acknowledge their length briefly and ask ONLY: "Will you need editing, custom cover design, and formatting?"',
    ];
  }
  if (!s.hasPhone) {
    if (isMarketingCallDeclined(s)) return buildMarketingDeclinedDirective(s);
    const namePrefix = !s.explicitAuthorName ? 'name, ' : '';
    const gwNote = s.isIdeaOrNotStarted ? ' (noting we can cover ghostwriting alongside publishing and marketing)' : '';
    const fields = s.hasEmail
      ? `${namePrefix}best phone number`
      : `${namePrefix}best email and phone number`;
    return [
      `- PUBLISHING + MARKETING STEP 3 DIRECTIVE (ASSURE MARKETING + INVITE ON CALL FOR FULL DETAILS): Publishing discovery is complete!
  • Bubble 1: Acknowledge their manuscript details warmly${gwNote} and clearly assure them that we handle both their full publishing setup and a tailored book marketing campaign together under one roof (publishing and marketing are separate plans, nothing is complimentary, and no dollar prices yet).
  • Bubble 2: Invite them to a quick call to walk through publishing and marketing together, asking for their ${fields}.`,
    ];
  }
  return [];
}

function buildMarketingOnlyDirectives(s: MarketingDirectiveInput, hook: string): string[] {
  if (!s.mktBookPlatformAnswered) {
    return [
      `- MARKETING-ONLY Q1 DIRECTIVE (BOOK INFO): Ask naturally in 1 crisp message: "Got it${s.explicitAuthorName ? `, ${s.explicitAuthorName}` : ''}! Tell me a bit about your book - what is its title or genre, and which platform(s) is it currently published on?"`,
    ];
  }
  if (!s.mktGoalAnswered) {
    return [
      '- MARKETING-ONLY Q2 DIRECTIVE (MARKETING GOALS ONLY): Acknowledge their book warmly in 1 short sentence and ask ONLY: "What are your main marketing goals for your book right now (for example: building visibility, boosting sales, author branding, or bestseller and PR reach)?"',
    ];
  }
  if (!s.mktBudgetAnswered) {
    return [
      '- MARKETING-ONLY Q3 DIRECTIVE (MARKETING BUDGET — EXPLICIT EXCEPTION TO PUBLISHING NO-BUDGET RULE): Acknowledge their marketing goals warmly in 1 short sentence and ask ONLY: "To match the right marketing campaign to your goals, what approximate budget range do you have in mind for marketing?"',
    ];
  }
  if (!s.hasPhone) {
    // Call first: the price is only pitched after a declined call + email, or when the visitor keeps asking.
    if (!isMarketingCallDeclined(s)) return buildMarketingCallOfferDirective(s, hook);
    if (!visitorEarnedMarketingPrice(s) || s.marketingPriceAlreadyShared) return buildMarketingDeclinedDirective(s);
    const tierToPresent: MarketingTierKey = s.matchedMarketingTier || entryPlan().id;
    const planDetails = formatPlanOverviewForPrompt(tierToPresent, s.wantsPublishingIncluded);
    const namePrefix = !s.explicitAuthorName ? 'name, ' : '';
    const fields = s.hasEmail
      ? `${namePrefix}best phone number`
      : `${namePrefix}best email and phone number`;
    const lowBudgetNote =
      s.mktBudgetAmount != null && s.mktBudgetAmount < entryPlan().minPrice
        ? ` Note warmly that ${entryPlan().name} (${entryPlan().priceLabel}) is our entry marketing option.`
        : '';
    return [
      `- MARKETING-ONLY POST-DECLINE PLAN BREAKDOWN DIRECTIVE: The visitor declined the call but shared their email (or asked for the price again)!
${planDetails}
• Bubble 1: Present a clear, detailed breakdown of the matched bundle above (key deliverables, platforms, timeline, and exact price ${MARKETING_PLANS[tierToPresent].priceLabel}) tailored to their goals and budget.${lowBudgetNote}
• Bubble 2: Gently ask whether they would like a quick call to go through it (asking for their ${fields}), or keep going right here in chat. NO pressure, and NEVER repeat the same call ask back-to-back.`,
    ];
  }
  return [];
}

const MARKETING_REQUEST_REGEX = /\b(need|want|also|too|interested|looking for)\b[^.?!]{0,40}\bmarketing\b|\bmarketing\b[^.?!]{0,20}\b(too|also|as well)\b/i;

export function buildMarketingStateDirectives(s: MarketingDirectiveInput, unlockedHookGuidance: string): string[] {
  const directives = buildMarketingFlowDirectives(s, unlockedHookGuidance);
  if (!MARKETING_REQUEST_REGEX.test(s.lastHumanText)) return directives;
  return [
    `- MARKETING REQUEST JUST MADE ("${s.lastHumanText}"): first answer it in one or two useful sentences (yes, we have 2-month and 3-month customized marketing plans covering social media, articles, a video trailer and keyword work, separate from publishing; no prices). Then do the step below; do not jump past a book question that is still unanswered.`,
    ...directives,
  ];
}

function buildMarketingFlowDirectives(
  s: MarketingDirectiveInput,
  unlockedHookGuidance: string
): string[] {
  // 1. Explicit marketing pricing / bundle breakdown ask
  if (
    s.userExplicitlyAskingPricingOrBudget ||
    (s.matchedMarketingTier && /\b(price|cost|quote|tier|bundle|plan|include)\b/i.test(s.lastHumanText))
  ) {
    if (!visitorEarnedMarketingPrice(s) && !s.marketingPriceAlreadyShared) {
      return isMarketingCallDeclined(s)
        ? buildMarketingDeclinedDirective(s)
        : buildMarketingCallOfferDirective(s, unlockedHookGuidance);
    }
    const planDetails = formatPlanOverviewForPrompt(s.matchedMarketingTier, s.wantsPublishingIncluded);
    const namePrefixNeeded = !s.explicitAuthorName ? 'name, ' : '';
    const cta = s.hasPhone
      ? 'Ask whether they would like a quick call right now or at a day and time that suits them.'
      : `Ask ONLY for their ${s.hasEmail ? `${namePrefixNeeded}best phone number` : `${namePrefixNeeded}best email and phone number`} (NEVER ask "which platform(s) is it currently published on?" for unpublished books!).`;
    return [
      `- MARKETING PLAN & PRICING DIRECTIVE:
${planDetails}
• State the exact price (${s.matchedMarketingTier ? MARKETING_PLANS[s.matchedMarketingTier].priceLabel : activePriceList()}) and make clear book publishing is not included.
• Closing Step: ${cta}`,
    ];
  }

  // 2A. Unpublished / New Book needing BOTH Publishing + Marketing
  if (s.marketingSubMode === 'PUBLISHING_AND_MARKETING') {
    const pubMktDirectives = buildPublishingAndMarketingDirectives(s);
    if (pubMktDirectives.length > 0) return pubMktDirectives;
  } else {
    // 2B. Marketing-Only (Already-Published Book): Book -> Goals -> Budget -> Detailed Plan + Call Invite
    const mktOnlyDirectives = buildMarketingOnlyDirectives(s, unlockedHookGuidance);
    if (mktOnlyDirectives.length > 0) return mktOnlyDirectives;
  }

  return [
    `- MARKETING CALL DIRECTIVE: Phone is on file! Call "validate_and_save_lead" first. Calls work exactly like publishing: with a phone number AND explicit consent to be called now, invoke "trigger_new_live_outbound_call"; otherwise ask whether now or a day and time suits them, and use "schedule_new_followup_call" for a later time. Put their book details, marketing goals, budget (if shared) and matched plan inside "notes".`,
  ];
}
