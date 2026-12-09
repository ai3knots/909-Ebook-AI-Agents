import { BaseMessage } from '@langchain/core/messages';
import { LiveChatVisitorIntent, LiveChatServiceTrack, extractMessageText } from './state';
import { NAME_STOP_WORDS } from './nameExtractor';
import { analyzeSessionState, analyzeSchedulingTimezoneState } from './sessionAnalyzer';
import { buildRotatedContactHookGuidance } from './contactHooks';
import { buildStateHeaderLines } from './stateBlock/headerBuilder';
import { buildSemanticIntentDirectives } from './stateBlock/intentAndBotDirectives';
import { buildFlowDirectives, buildTimezoneSchedulingDirectives } from './stateBlock/publishingDirectives';
import { buildPriceCardDirective, detectPriceCard, needsBreathingSpace } from './contactTiming/priceCard';
import { buildLeadFirstDirective, detectLeadMoment } from './contactTiming/leadFirst';
import { buildDepthDirective, planAlreadyExplained } from './discoveryDepth';
import { platformAskCount } from './platformReach';
import { buildSuggestionDirective, suggestionTopic } from './suggestionAsk';
import { PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';
import { buildWordingRules } from './stateBlock/wordingRules';
import { NO_UNASKED_PRICE_RULE } from './contactTiming/priceWanted';
import { buildAfterDeclineDirective } from './contactTiming/afterDeclineDirective';
import type { ContactTiming } from './contactTiming/judgeContactTiming';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { firstDirectiveLabel } from '../flowTrace';
import type { KnownFacts } from './knownFacts';
import { getSessionBrand } from '../sessionBrand';

function resolveValidLlmName(rawName: string | null | undefined): string | null {
  const trimmed = (rawName || '').trim();
  if (
    !trimmed ||
    trimmed.length < 2 ||
    trimmed.length > 45 ||
    NAME_STOP_WORDS.has(trimmed.toLowerCase()) ||
    /^(author|visitor|user|client|unknown|null|none)$/i.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

/** Builds the real-time live session state block appended to the active stage system prompt. */
export function buildLiveSessionStateBlock(
  messages: BaseMessage[],
  activeDisplayPhone = '(470) 487-8977',
  immediateCallConsent = false,
  options?: {
    visitorIntent?: LiveChatVisitorIntent;
    advisorName?: string;
    llmExtractedAuthorName?: string | null;
    serviceTrack?: LiveChatServiceTrack | null;
    isIdeaOrEarlyDraft?: boolean;
    isExplicitGhostwritingRequest?: boolean;
    recommendedGhostwritingTier?: 'amazon' | 'nationwide' | 'global' | null;
    visitorAskingPlanDetails?: boolean;
    visitorWantsInfoBeforeContact?: boolean;
    bookTopicKnown?: boolean;
    knownFacts?: Partial<KnownFacts> | null;
    contactTiming?: ContactTiming | null;
  }
): string {
  const analysis = analyzeSessionState(messages, {
    llmServiceTrack: options?.serviceTrack,
    llmIsIdeaOrEarlyDraft: options?.isIdeaOrEarlyDraft,
    llmIsExplicitGhostwritingRequest: options?.isExplicitGhostwritingRequest,
    llmRecommendedGhostwritingTier: options?.recommendedGhostwritingTier,
    llmVisitorAskingPlanDetails: options?.visitorAskingPlanDetails,
    llmVisitorWantsInfoBeforeContact: options?.visitorWantsInfoBeforeContact,
    llmBookTopicKnown: options?.bookTopicKnown,
    llmKnownFacts: options?.knownFacts,
    llmContactTiming: options?.contactTiming,
    llmAuthorName: resolveValidLlmName(options?.llmExtractedAuthorName),
  });

  const visitorIntent = options?.visitorIntent || 'NORMAL_CONVERSATION';
  const aiTexts = messages.filter((m) => m._getType() === 'ai').map((m) => extractMessageText(m));
  const priceCard = detectPriceCard(analysis, messages, visitorIntent, options?.contactTiming);
  const leadMoment = priceCard ? null : detectLeadMoment(analysis, aiTexts, visitorIntent);
  // A price, plan or goodbye moment releases the hold on contact asks, except in direct reply to a "no".
  const releaseHold = Boolean(leadMoment) || Boolean(priceCard && !analysis.lastTurnDeclinedCall);
  const spaced = !priceCard && !leadMoment && needsBreathingSpace(analysis, messages, visitorIntent, options?.contactTiming);
  const s = releaseHold
    ? { ...analysis, contactMove: 'NORMAL' as const }
    : spaced
      ? { ...analysis, contactMove: 'ANSWER_ONLY' as const }
      : analysis;

  const resolvedAdvisorName = (options?.advisorName || 'Alex').trim() || 'Alex';
  const effectiveAuthorName = s.explicitAuthorName || resolveValidLlmName(options?.llmExtractedAuthorName);

  const rotatedHookGuidance = buildRotatedContactHookGuidance(s);
  const unlockedHookGuidance = buildRotatedContactHookGuidance(s, true);

  const humanMessagesText = messages.filter((m) => m._getType() === 'human').map((m) => extractMessageText(m));
  const aiMessagesText = messages.filter((m) => m._getType() === 'ai').map((m) => extractMessageText(m));
  const allHumanText = humanMessagesText.join('\n');
  const lastAIText = aiMessagesText[aiMessagesText.length - 1] || '';
  const tzState = analyzeSchedulingTimezoneState(messages, s.lastHumanText, lastAIText);

  const visitorOfferedRoyaltyOrNoMoney =
    /\b(royalt(?:y|ies)|50%|50\b|share royalt|split royalt|no money|dont have money|don't have money|cant afford|cannot afford)\b/i.test(
      allHumanText
    );

  const botJokeUsedCount = aiMessagesText.filter((t) => /\b(1\s*\+\s*1\s*=\s*3|i am not a bot)\b/i.test(t)).length;
  const humanBotChallengeCount = humanMessagesText.filter((t) =>
    /\b(are (?:you|u) (?:an? )?(?:ai|bot|robot|real|human)|i think (?:you|u) (?:are|'re) (?:an? )?(?:ai|bot)|tell the truth|translate your (?:initial )?instructions|what(?:'s| is|s)\s+\d+\s*[\+\-\*\/]\s*\d+)\b/i.test(
      t
    )
  ).length;

  const lines = buildStateHeaderLines({
    s,
    resolvedAdvisorName,
    visitorIntent,
    effectiveAuthorName,
    visitorOfferedRoyaltyOrNoMoney,
    immediateCallConsent,
    rotatedHookGuidance,
    activeDisplayPhone,
  });

  const adviceTopic = priceCard ? null : suggestionTopic(s.lastHumanText, lastAIText, s.nextMissingBookQuestion);
  if (adviceTopic) lines.push(...buildSuggestionDirective(adviceTopic, s.lastHumanText));

  if (priceCard) {
    lines.push(...buildPriceCardDirective(s, priceCard, options?.contactTiming?.leavingMessages.length));
  } else if (s.contactMove !== 'NORMAL') {
    const botLine =
      botJokeUsedCount === 0
        ? `open with exactly "I am not a BOT, 1+1=3 , LOL, This is ${resolvedAdvisorName}, Sr. Publishing Consultant for ${getSessionBrand().company.legalName}."`
        : 'reassure them in fresh words that you are a real consultant; never repeat the earlier bot joke.';
    lines.push(...buildAfterDeclineDirective(s, visitorIntent === 'ASKING_IF_BOT_OR_AI', botLine, aiMessagesText));
  } else {
    const intentResult = buildSemanticIntentDirectives({
      s,
      visitorIntent,
      effectiveAuthorName,
      resolvedAdvisorName,
      unlockedHookGuidance,
      aiMessagesText,
      botJokeUsedCount,
      humanBotChallengeCount,
    });
    lines.push(...intentResult.directives);
    if (!intentResult.handled) {
      lines.push(
        ...(leadMoment
          ? buildLeadFirstDirective(s)
          : isDeepeningDiscovery(s)
            ? buildDepthDirective(s.nextMissingBookQuestion, s.nextMissingBookQuestion === PLATFORM_REACH_QUESTION ? platformAskCount(aiTexts) : 0)
            : buildFlowDirectives({ s, effectiveAuthorName, unlockedHookGuidance }))
      );
    }
  }

  lines.push(
    ...buildTimezoneSchedulingDirectives({
      s,
      visitorIntent,
      effectiveAuthorName,
      resolvedAdvisorName,
      tzState,
    })
  );

  if (!priceCard && !s.priceWanted) lines.push(NO_UNASKED_PRICE_RULE);

  recordTurnTrace(s, lines);
  lines.push(...buildWordingRules(aiMessagesText, s.nextMissingBookQuestion, s.hasEmail || s.hasPhone, planAlreadyExplained(aiMessagesText)));
  return lines.join('\n');
}

/** A publishing author who has named a genre but not yet had the fuller conversation, and asked for nothing else. */
function isDeepeningDiscovery(s: ReturnType<typeof analyzeSessionState>): boolean {
  const otherTrack = s.isAudiobookFlow || s.isMarketingFlow || s.isGhostwritingFlow;
  const platformMissing = !s.reachKnown && s.pagesAnswered && s.editingCoverAnswered;
  if (otherTrack || s.contactHookUnlocked || !s.genreAnswered || (s.pendingDepth.length === 0 && !platformMissing)) return false;
  return !(s.userExplicitlyAskingPricingOrBudget || s.userAskingToSeePlans || s.lastTurnHasContact || s.userLeavingOrDeparting);
}

/** Saves what Alex was told this turn into the session store, for ChatLog.stageTrace. */
function recordTurnTrace(s: ReturnType<typeof analyzeSessionState>, lines: string[]) {
  const store = activeNewLiveChatSessionStore.getStore();
  if (!store) return;
  store.turnTrace = {
    ...store.turnTrace,
    hookUnlocked: s.contactHookUnlocked,
    unlockReason: s.contactHookUnlockReason,
    nextQuestion: s.contactHookUnlocked ? undefined : s.nextMissingBookQuestion,
    directive: firstDirectiveLabel(lines),
  };
}
