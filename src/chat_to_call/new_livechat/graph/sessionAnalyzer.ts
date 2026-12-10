import { PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';
import { BaseMessage } from '@langchain/core/messages';
import { extractMessageText } from './state';
import { AI_ASKED_NAME_REGEX, extractExplicitAuthorName } from './nameExtractor';
import { analyzeGhostwritingState, type GhostwritingPlanName, type LiveChatServiceTrack } from './ghostwritingHelpers';
import { analyzeAudiobookState } from './audiobookHelpers';
import { analyzeMarketingState } from './marketingHelpers';
import { countAiPromptTurns, scanSessionTurns } from './session/turnScanner';
import { analyzeContactAndCallSignals } from './session/contactAndCallSignals';
import { analyzePricingAndPlanSignals, type PublishingPlanName } from './session/pricingAndPlans';
import { DEPTH_QUESTIONS, pendingDepthTopics, type DepthKey } from './discoveryDepth';
import { asksForACall } from './contactTiming/callRequest';
import { applyContactTiming } from './contactTiming/resolveContactMove';
import type { ContactTiming } from './contactTiming/judgeContactTiming';
import { applyKnownFactsToTurns, type KnownFacts } from './knownFacts';
import { isPlatformReachKnown } from './platformReach';
import { isPriceWanted } from './contactTiming/priceWanted';
import { isLeadOnlySession } from '../sessionBrand';

/** Lead-only chats hold the name ask until the visitor has sent this many messages. */
export const NAME_ASK_AFTER_VISITOR_MESSAGES = 3;

export const SCHEDULING_TZ_REGEX =
  /\b(est|edt|eastern|cst|cdt|central|mst|mdt|mountain|pst|pdt|pacific|western|akst|hst|utc|gmt|pkt|et|ct|mt|pt)\b/i;
export const CLOCK_TIME_REGEX =
  /\b((?:2[0-3]|1\d|0?[1-9]):[0-5]\d|(?:1[0-2]|0?[1-9])\s*(?:am|pm)|(?:after|at|around|by|before)\s+(?:1[0-2]|0?[1-9])(?::[0-5]\d)?)\b(?!\s*(?:pages?|words?|chapters?|%|dollars?|platforms?|books?)\b)/i;
export const RELATIVE_DELAY_REGEX = /\b(?:in|after)\s+\d+\s*(?:min|minute|mins|minutes|hr|hour|hrs|hours)\b/i;

/** Analyzes whether the visitor provided a clock time and/or timezone for scheduling a call. */
export function analyzeSchedulingTimezoneState(messages: BaseMessage[], lastHumanText: string, lastAIText: string) {
  const humanTexts = messages.filter((m) => m._getType() === 'human').map((m) => extractMessageText(m));
  const allHumanText = humanTexts.join('\n');
  const priorHumanTexts = humanTexts.slice(0, -1);

  const lastTurnHasClockTime = CLOCK_TIME_REGEX.test(lastHumanText) && !RELATIVE_DELAY_REGEX.test(lastHumanText);
  const anyTurnHasTimezone = SCHEDULING_TZ_REGEX.test(allHumanText);
  const lastTurnHasTimezone = SCHEDULING_TZ_REGEX.test(lastHumanText);
  const clockTimeGivenWithoutTimezone = lastTurnHasClockTime && !anyTurnHasTimezone;

  const lastPriorClockTimeMsg =
    [...priorHumanTexts].reverse().find((t) => CLOCK_TIME_REGEX.test(t) && !RELATIVE_DELAY_REGEX.test(t)) || '';
  const timezoneProvidedAfterClockTime =
    lastTurnHasTimezone &&
    (Boolean(lastPriorClockTimeMsg) || /\b(time\s*zone|eastern|pacific|central|mountain)\b/i.test(lastAIText));

  return {
    lastTurnHasClockTime,
    lastTurnHasTimezone,
    clockTimeGivenWithoutTimezone,
    lastPriorClockTimeMsg,
    timezoneProvidedAfterClockTime,
  };
}

function resolveNextMissingPublishingQuestion(opts: {
  explicitAuthorName: string | null;
  nameAskedByAI: boolean;
  genreAnswered: boolean;
  genreAskCount: number;
  pagesAnswered: boolean;
  pagesAskCount: number;
  editingCoverAnswered: boolean;
  manuscriptFormatType: 'digital' | 'handwritten' | null;
  depth: DepthKey[];
}): string {
  if (!opts.explicitAuthorName && !opts.nameAskedByAI) {
    return "May I know your name so I know who I'm chatting with?";
  }
  if (!opts.genreAnswered) {
    if (opts.genreAskCount >= 2) return 'Do you already have a draft written, or are you just getting started with an idea?';
    if (opts.genreAskCount === 1) return "Are you working on fiction, nonfiction, a children's book, or something else?";
    return 'What is your book about, or what genre are you working on?';
  }
  // Length and editing are asked one at a time, never as a double question.
  if (opts.depth.includes('story')) return DEPTH_QUESTIONS.story;
  if (!opts.pagesAnswered) {
    return opts.pagesAskCount >= 1
      ? 'Roughly how far along is your manuscript or outline so far?'
      : 'Roughly how many pages or words do you have written so far?';
  }
  if (!opts.editingCoverAnswered) {
    if (opts.manuscriptFormatType === 'handwritten') {
      return PLATFORM_REACH_QUESTION;
    }
    return 'Is your manuscript already edited and formatted, or will you need help with that?';
  }
  if (opts.depth.includes('cover')) return DEPTH_QUESTIONS.cover;
  if (opts.depth.includes('launch')) return DEPTH_QUESTIONS.launch;
  return PLATFORM_REACH_QUESTION;
}

function detectPublishedVsNewBookScope(allHumanText: string, allAIText: string, lastHumanText: string) {
  const userSpecifiedNewBook = /\b(new book|next book|another book|second book|next title|brand new)\b/i.test(lastHumanText);
  const anyNewBookCue = /\b(brand new book|new book|unpublished|not published|haven'?t published)\b/i.test(allHumanText);
  const isFirstTimeAuthor = /\bfirst[- ]time author\b/i.test(allHumanText);
  const userConfirmedAlreadyPublished =
    /\b(already published|my published book|for my published|published book|currently published|existing book|live on amazon|published on amazon|published on kdp|self[- ]?published)\b/i.test(
      allHumanText
    );
  const aiAskedPublishedVsNewBook =
    /\b(publish a new book|marketing and distribution services for your published book|working on your next title|marketing support for your published book)\b/i.test(
      allAIText
    );
  const userClickedPublishedAuthor = /\bpublished author\b/i.test(allHumanText);
  const replyIsAmbiguousScope =
    /\b(both|marke?t[a-z]{0,4}ing\s+and\s+publ?i?sh\w*|publ?i?sh\w*\s+and\s+marke?t[a-z]{0,4}ing|marketing\s+and\s+publ?i?sh\w*\s+of\s+book|all of (?:it|them)|either|not sure|don'?t know|dont know|maybe|depends|which one)\b/i.test(
      lastHumanText
    );
  const needsPublishedVsNewBookClarification =
    (aiAskedPublishedVsNewBook || (userClickedPublishedAuthor && !isFirstTimeAuthor)) &&
    replyIsAmbiguousScope &&
    !userSpecifiedNewBook &&
    !userConfirmedAlreadyPublished;

  return { userSpecifiedNewBook, anyNewBookCue, isFirstTimeAuthor, userConfirmedAlreadyPublished, needsPublishedVsNewBookClarification };
}

/** When the LLM knows whether the book is new or published, never ask "new or already published?" again. */
function applyPublishedStatus(
  scope: ReturnType<typeof detectPublishedVsNewBookScope>,
  status?: 'new' | 'published' | 'unknown'
) {
  if (status === 'published') return { ...scope, userConfirmedAlreadyPublished: true, needsPublishedVsNewBookClarification: false };
  if (status === 'new') return { ...scope, anyNewBookCue: true, needsPublishedVsNewBookClarification: false };
  return scope;
}

/** Visitor messages (the opener click counts as one) after which a still-locked contact ask opens anyway. */
export const STALL_USER_MESSAGES = 9;

/** Which normal rule opened the contact ask, or null while it is still locked. */
function resolveNormalUnlockReason(r: {
  bookDiscoveryComplete: boolean;
  planSuggested: boolean;
  planFits: boolean;
  alreadyPublishedOrDistribution: boolean;
  contactGiven: boolean;
  discountAfterPlans: boolean;
}): string | null {
  if (r.contactGiven) return 'contact_given';
  if (r.bookDiscoveryComplete) return 'discovery_complete';
  if (r.planSuggested) return 'plan_suggested';
  if (r.planFits) return 'plan_fits';
  if (r.alreadyPublishedOrDistribution) return 'published_marketing';
  if (r.discountAfterPlans) return 'discount_after_plans';
  return null;
}

/** Aggregates conversation state across discovery, pricing, contact, and track-specific helpers. */
export function analyzeSessionState(
  messages: BaseMessage[],
  options?: {
    llmServiceTrack?: LiveChatServiceTrack | null;
    llmIsIdeaOrEarlyDraft?: boolean;
    llmIsExplicitGhostwritingRequest?: boolean;
    llmRecommendedGhostwritingTier?: 'amazon' | 'nationwide' | 'global' | null;
    llmVisitorAskingPlanDetails?: boolean;
    llmVisitorWantsInfoBeforeContact?: boolean;
    /** The LLM judged that the visitor already described what the book is about (genre/topic known). */
    llmBookTopicKnown?: boolean;
    /** Facts the LLM judged the visitor already gave; they can only mark questions as answered. */
    llmKnownFacts?: Partial<KnownFacts> | null;
    /** LLM judgement of declines and whether this is a good moment to ask for contact again. */
    llmContactTiming?: ContactTiming | null;
    /** The name the stage evaluator read from the chat, so a name it understood is never asked again. */
    llmAuthorName?: string | null;
  }
) {
  const turns = scanSessionTurns(messages, options?.llmIsIdeaOrEarlyDraft);
  // Keyword scanning misses phrasing like "I want to write my journey"; trust the semantic LLM verdict too.
  if (options?.llmBookTopicKnown) turns.genreAnswered = true;
  applyKnownFactsToTurns(turns, options?.llmKnownFacts);
  const facts = options?.llmKnownFacts;
  const allHumanText = turns.humanTexts.join('\n');
  const allAIText = turns.aiTexts.join('\n');
  const lastHumanText = turns.humanTexts[turns.humanTexts.length - 1] || '';
  const lastAIText = turns.aiTurnBlocks[turns.aiTurnBlocks.length - 1] || turns.aiTexts[turns.aiTexts.length - 1] || '';

  const explicitAuthorName = extractExplicitAuthorName(turns.humanTexts) || turns.contextualAuthorName;
  const counts = countAiPromptTurns(turns.aiTurnBlocks);
  const contact = analyzeContactAndCallSignals(
    messages,
    allHumanText,
    allAIText,
    lastHumanText,
    lastAIText,
    turns.contextualContactRefusal
  );
  const pricing = analyzePricingAndPlanSignals(turns.humanTexts, allAIText, lastHumanText, lastAIText);
  const scope = applyPublishedStatus(
    detectPublishedVsNewBookScope(allHumanText, allAIText, lastHumanText),
    facts?.publishedStatus
  );

  // Lead-only: no name ask in the first few turns. Treated as "handled" so no flow asks it early.
  const nameAskDeferred =
    isLeadOnlySession() && !explicitAuthorName && turns.humanTexts.length < NAME_ASK_AFTER_VISITOR_MESSAGES;
  const nameAskedByAI = AI_ASKED_NAME_REGEX.test(allAIText) || nameAskDeferred;
  const editingCoverAskedByAI = /\b(editing|edited)\b[\s\S]{0,90}\b(cover|formatting)\b/i.test(allAIText);
  const userStatedGoals =
    turns.goalsAskedByAI &&
    /\b(bestseller|readers|audience|legacy|amazon|kindle|worldwide|world wide|global|nationwide|platforms?|multiple|everywhere|both|all of them|bookstores?)\b/i.test(allHumanText);
  // Where they want the book also counts when they volunteer it before being asked.
  const volunteeredReach = /\b(multiple platforms|all platforms|amazon only|only (?:on )?amazon|worldwide|world wide)\b/i.test(allHumanText);
  const goalsAnswered = turns.goalsAnswered || userStatedGoals || volunteeredReach;

  const reachKnown = isPlatformReachKnown(
    messages
      .filter((m) => m._getType() === 'human' || m._getType() === 'ai')
      .map((m) => ({ role: m._getType() as 'human' | 'ai', text: extractMessageText(m) })),
    facts?.reachKnown
  );

  const isAmbiguousLastReply =
    !scope.needsPublishedVsNewBookClarification &&
    !contact.lastTurnHasContact &&
    /^(?:not sure|i'?m not sure|don'?t know|dont know|i don'?t know|maybe|depends|either|which one|i guess)[.!?]*$/i.test(lastHumanText.trim());

  const hasAnyMarketingCue = /\b(marke?t[a-z]{0,4}ing|worldwide distribution|bookstore|promotion|promote)\b/i.test(allHumanText);
  const hasCombinedMktPubCue = hasAnyMarketingCue && /\bpublish(?:ing|ed)?\b/i.test(allHumanText);
  const isMarketingOrDistributionFlow =
    Boolean(explicitAuthorName || nameAskedByAI) &&
    !scope.needsPublishedVsNewBookClarification &&
    (hasCombinedMktPubCue ||
      (!scope.userSpecifiedNewBook &&
        /\b(marke?t[a-z]{0,4}ing|worldwide distribution|bookstore|promotion|promote|current book|already published|published book|existing book)\b/i.test(allHumanText) &&
        !/\b(brand new book|new book i'?m|working on a new book|unpublished)\b/i.test(allHumanText)));

  const alreadyPublishedOrDistribution =
    isMarketingOrDistributionFlow &&
    turns.mktBookPlatformAnswered &&
    turns.mktGoalAnswered &&
    turns.mktAudienceAnswered &&
    turns.humanTexts.length >= 2;

  const ab = analyzeAudiobookState(messages, {
    allHumanText,
    allAIText,
    explicitAuthorName,
    nameAskedByAI,
    genreAnswered: turns.genreAnswered,
    isMarketingOrDistributionFlow,
    llmServiceTrack: options?.llmServiceTrack,
  });

  const mkt = analyzeMarketingState({
    allHumanText,
    allAIText,
    isMarketingOrDistributionFlow,
    isAudiobookFlow: ab.isAudiobookFlow,
    mktBookPlatformAnswered: turns.mktBookPlatformAnswered,
    mktGoalAnswered: turns.mktGoalAnswered,
    mktBudgetAnswered: turns.mktBudgetAnswered,
    mktBudgetAmount: turns.mktBudgetAmount,
    mktAudienceAnswered: turns.mktAudienceAnswered,
    mktPlatformExpandAnswered: turns.mktPlatformExpandAnswered,
    isFirstTimeAuthor: scope.isFirstTimeAuthor,
    userConfirmedAlreadyPublished: scope.userConfirmedAlreadyPublished,
    userSpecifiedNewBook: scope.userSpecifiedNewBook || scope.anyNewBookCue,
    needsPublishedVsNewBookClarification: scope.needsPublishedVsNewBookClarification,
    genreAnswered: turns.genreAnswered,
    pagesAnswered: turns.pagesAnswered,
    manuscriptCompletedOrWriting: turns.manuscriptCompletedOrWriting,
    editingCoverAnswered: turns.editingCoverAnswered,
    isIdeaOrNotStarted: turns.isIdeaOrNotStarted,
    llmServiceTrack: options?.llmServiceTrack,
  });

  const gw = analyzeGhostwritingState(messages, {
    allHumanText,
    allAIText,
    explicitAuthorName,
    nameAskedByAI,
    genreAnswered: turns.genreAnswered,
    manuscriptCompletedOrWriting: turns.manuscriptCompletedOrWriting,
    isMarketingOrDistributionFlow: mkt.isMarketingFlow,
    llmServiceTrack: ab.isAudiobookFlow ? 'AUDIOBOOK' : mkt.isMarketingFlow ? 'MARKETING_DISTRIBUTION' : options?.llmServiceTrack,
    llmIsIdeaOrEarlyDraft: options?.llmIsIdeaOrEarlyDraft,
    llmIsExplicitGhostwritingRequest: options?.llmIsExplicitGhostwritingRequest,
    llmRecommendedGhostwritingTier: options?.llmRecommendedGhostwritingTier,
    llmLengthKnown: Boolean(facts?.lengthKnown),
    llmWantsUsToWrite: Boolean(facts?.wantsUsToWrite),
  });

  const resolvedSpecificPlan: PublishingPlanName | GhostwritingPlanName | null = gw.isGhostwritingFlow
    ? gw.specificGhostwritingPlanSuggested
    : pricing.specificPlanSuggested;

  const timing = applyContactTiming(
    {
      contactExplicitlyRefused: contact.contactExplicitlyRefused || Boolean(options?.llmVisitorWantsInfoBeforeContact),
      lastTurnDeclinedCall: contact.lastTurnDeclinedCall,
      contactAskTurnCount: counts.contactAskTurnCount,
      contactGiven: contact.hasEmail || contact.hasPhone,
      askingPrice: pricing.userExplicitlyAskingPricingOrBudget,
    },
    // They are asking to talk right now, so nothing earlier counts as "no" for this turn.
    asksForACall(lastHumanText) && options?.llmContactTiming
      ? { ...options.llmContactTiming, visitorWantsContactNow: true }
      : options?.llmContactTiming
  );
  const effectiveContactRefused = timing.contactExplicitlyRefused;
  const effectiveAskingToSeePlans =
    pricing.userAskingToSeePlans || Boolean(options?.llmVisitorAskingPlanDetails);

  const manuscriptFormatNeeded = false;

  const depth = pendingDepthTopics(turns.aiTexts, turns.humanTexts, facts);

  const bookDiscoveryComplete = ab.isAudiobookFlow
    ? ab.audiobookScopeComplete
    : mkt.isMarketingFlow
      ? mkt.marketingDiscoveryComplete
      : gw.isGhostwritingFlow
        ? turns.genreAnswered && gw.ghostwritingScopeAnswered
        : // Publishing: the platform question ("Amazon only, or multiple platforms?") is part of discovery,
          // so the plan and contact ask wait until we know where they want the book.
          turns.genreAnswered && turns.pagesAnswered && !manuscriptFormatNeeded && turns.editingCoverAnswered && (Boolean(resolvedSpecificPlan) || (reachKnown && depth.length === 0));

  const normalUnlockReason = resolveNormalUnlockReason({
    bookDiscoveryComplete,
    planSuggested: Boolean(resolvedSpecificPlan),
    planFits: pricing.userConfirmedPlanFits,
    alreadyPublishedOrDistribution,
    contactGiven: contact.hasEmail || contact.hasPhone || contact.lastTurnHasContact,
    discountAfterPlans:
      (pricing.allThreePlansAlreadyShown || gw.allThreeGhostwritingPlansAlreadyShown) &&
      /\b(discount|deal|offer|lower|afford)\b/i.test(lastHumanText),
  });
  // SAFETY NET: real visitors don't follow the script, so the gates above can stay closed forever.
  // Only when they are STILL closed after STALL_USER_MESSAGES messages, open the contact ask anyway.
  // Chats where the normal flow already opened it are untouched; visitors who asked for info first are never pushed.
  const stalledUnlock =
    !normalUnlockReason && turns.humanTexts.length >= STALL_USER_MESSAGES && !effectiveContactRefused;
  const contactHookUnlocked = Boolean(normalUnlockReason) || stalledUnlock;
  const contactHookUnlockReason = normalUnlockReason || (stalledUnlock ? 'stall_safety_net' : 'locked');

  const nextMissingBookQuestion = ab.isAudiobookFlow
    ? ab.nextMissingAudiobookQuestion
    : mkt.isMarketingFlow
      ? mkt.nextMissingMarketingQuestion
      : gw.isGhostwritingFlow
        ? gw.nextMissingGhostwritingQuestion
        : resolveNextMissingPublishingQuestion({
            explicitAuthorName: explicitAuthorName || options?.llmAuthorName?.trim() || null,
            nameAskedByAI,
            genreAnswered: turns.genreAnswered,
            genreAskCount: counts.genreAskCount,
            pagesAnswered: turns.pagesAnswered,
            pagesAskCount: counts.pagesAskCount,
            editingCoverAnswered: turns.editingCoverAnswered,
            manuscriptFormatType: turns.manuscriptFormatType,
            depth,
          });

  return {
    ...ab,
    ...mkt,
    ...gw,
    ...counts,
    ...contact,
    ...pricing,
    ...timing,
    userAskingToSeePlans: effectiveAskingToSeePlans,
    explicitAuthorName,
    nameAskedByAI,
    nameAskDeferred,
    isFirstTimeAuthor: scope.isFirstTimeAuthor,
    userConfirmedAlreadyPublished: scope.userConfirmedAlreadyPublished,
    needsPublishedVsNewBookClarification: scope.needsPublishedVsNewBookClarification,
    isAmbiguousLastReply,
    isMarketingOrDistributionFlow,
    mktBookPlatformAnswered: turns.mktBookPlatformAnswered,
    mktGoalAnswered: turns.mktGoalAnswered,
    mktBudgetAnswered: turns.mktBudgetAnswered,
    mktBudgetAmount: turns.mktBudgetAmount,
    mktAudienceAnswered: turns.mktAudienceAnswered,
    mktPlatformExpandAnswered: turns.mktPlatformExpandAnswered,
    leadCaptured: contact.hasPhone,
    genreAnswered: turns.genreAnswered,
    pagesAnswered: turns.pagesAnswered,
    manuscriptFormatAnswered: turns.manuscriptFormatAnswered,
    manuscriptFormatType: turns.manuscriptFormatType,
    isHandwrittenManuscript: turns.manuscriptFormatType === 'handwritten',
    manuscriptFormatNeeded,
    editingCoverAnswered: turns.editingCoverAnswered,
    goalsAnswered,
    reachKnown,
    priceWanted: isPriceWanted({
      keywordAsking: pricing.userExplicitlyAskingPricingOrBudget,
      lastHumanText,
      lastAIText,
      timing: options?.llmContactTiming,
    }),
    userStatedGoals,
    userStatedBudget: false,
    goalsGivenBudgetMissing: false,
    bookDiscoveryComplete,
    contactHookUnlocked,
    contactHookUnlockReason,
    // Audiobook and marketing directives gate on their own flags, so the safety net must open those too.
    audiobookScopeComplete: ab.audiobookScopeComplete || stalledUnlock,
    marketingDiscoveryComplete: mkt.marketingDiscoveryComplete || stalledUnlock,
    nextMissingBookQuestion,
    pendingDepth: depth,
    editingCoverAskedByAI,
    goalsAskedByAI: turns.goalsAskedByAI,
    specificPlanSuggested: resolvedSpecificPlan,
    singlePlanPriceAlreadyGiven: pricing.singlePlanPriceAlreadyGiven || gw.ghostwritingStandardPriceAlreadyGiven,
    lastHumanText,
  };
}

export type SessionStateAnalysis = ReturnType<typeof analyzeSessionState>;
