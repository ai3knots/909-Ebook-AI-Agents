import type { BaseMessage } from '@langchain/core/messages';
import { detectPriceCard } from '../contactTiming/priceCard';
import { owesPriceRange, rangeLineFor, wantsStandardPrice } from '../contactTiming/priceAnswer';
import { analyzeSessionState } from '../sessionAnalyzer';
import { extractMessageText, type NewLiveChatAgentState } from '../state';
import { getSpecificPlanStandardPrice } from '../contactHooks';
import type { SessionStateAnalysis } from '../sessionAnalyzer';
import { ensureLeavingAsk } from './leavingAsk';
import { buildPriceSummary, pickGhostwritingPlan, replaceWithSummary } from './priceDelivery';
import { correctPlanPlatforms, planFromName } from './planPlatforms';
import { dropPriceSwap, ensureCallInvite, ensurePriceRange, withholdExactPrices } from './priceWithoutLead';
import { dropPriceBait, withholdUnaskedPrices } from './unaskedPrice';
import { holdPlanUntilPlatformKnown } from './planNeedsPlatform';
import { platformAskCount } from '../platformReach';
import { dropAnsweredIllustrationAsk } from './answeredIllustrations';
import { dropUnsaidReadiness } from './unsaidReadiness';
import { getSessionWording, isLeadOnlySession } from '../../sessionBrand';
import { replaceCallDisclaimer } from './leadOnlyCallDisclaimer';

/** Hard checks on the final reply of a turn, for rules a prompt alone does not hold reliably. */
export function guardReplyText(reply: string, state: typeof NewLiveChatAgentState.State): string {
  const s = analyzeSessionState(state.messages, {
    llmServiceTrack: state.serviceTrack,
    llmKnownFacts: state.knownFacts,
    llmContactTiming: state.contactTiming,
  });
  const publishingTalk = !s.isAudiobookFlow && !s.isMarketingFlow;
  const visitorText = state.messages.filter((m) => m._getType() === 'human').map((m) => extractMessageText(m)).join('\n');
  let checked = publishingTalk ? correctPlanPlatforms(reply, planFromName(s.specificPlanSuggested)) : reply;
  if (publishingTalk) {
    const aiTexts = state.messages.filter((m) => m._getType() === 'ai').map((m) => extractMessageText(m));
    checked = holdPlanUntilPlatformKnown(checked, s.lastHumanText, s.reachKnown, platformAskCount(aiTexts));
    checked = dropAnsweredIllustrationAsk(checked, visitorText);
    checked = dropUnsaidReadiness(checked, visitorText);
  }
  if (s.priceAskCount === 0 && !s.priceWanted) checked = dropPriceBait(checked);
  const card = detectPriceCard(s, state.messages, state.visitorIntent || 'NORMAL_CONVERSATION', state.contactTiming);
  checked = dropPriceSwap(checked);
  if (card === 'DELIVER' && wantsStandardPrice(s)) return shortPriceReply(checked, s, state.messages);
  if (card === 'PRICE' || card === 'DELIVER') {
    if (wantsStandardPrice(s)) return checked;
    const withheld = withholdExactPrices(checked);
    const line = rangeLineFor(s);
    const ranged = owesPriceRange(s) && line ? ensurePriceRange(withheld, line) : withheld;
    return s.lastTurnDeclinedCall ? ranged : ensureCallInvite(ranged);
  }
  if (!s.priceWanted) checked = withholdUnaskedPrices(checked, visitorText, nextStepLine(s));
  return card === 'LEAVING' ? ensureLeavingAsk(checked, state.contactTiming?.leavingMessages.length ?? 1, s.priceAskCount > 0) : checked;
}

/** What is left to say if a whole reply was nothing but unasked prices. */
function nextStepLine(s: SessionStateAnalysis): string {
  if (s.hasPhone) return getSessionWording().phoneSavedNextStep;
  if (s.hasEmail) return 'Thank you, I have your email saved. What is the best phone number to reach you on?';
  return s.contactHookUnlocked ? 'What would you like to know more about?' : s.nextMissingBookQuestion;
}

/** Right after the lead: the model's short lines plus a price summary composed in code. */
function shortPriceReply(reply: string, s: SessionStateAnalysis, messages: BaseMessage[]): string {
  if (s.isAudiobookFlow) return reply;
  const visitorText = messages.filter((m) => m._getType() === 'human').map((m) => extractMessageText(m)).join(' ');
  const plan = s.isGhostwritingFlow ? pickGhostwritingPlan(s.specificPlanSuggested, visitorText) : s.specificPlanSuggested;
  if (s.isGhostwritingFlow && !plan) return reply;
  const summary = buildPriceSummary({
    marketing: s.isMarketingFlow,
    marketingTier: s.matchedMarketingTier,
    needsPublishing: s.marketingSubMode === 'PUBLISHING_AND_MARKETING',
    recommendedPlan: plan,
    ghostwritingPrice: s.isGhostwritingFlow && plan ? getSpecificPlanStandardPrice(plan) : null,
    visitorText,
  });
  return summary ? replaceWithSummary(reply, summary) : reply;
}

/** Applies the checks to a model response; tool-call turns pass through untouched. */
export function guardReply<T extends BaseMessage>(response: T, state: typeof NewLiveChatAgentState.State): T {
  const toolCalls = (response as { tool_calls?: unknown[] }).tool_calls;
  const text = extractMessageText(response);
  if (toolCalls?.length || !text.trim()) return response;
  const checked = guardReplyText(text, state);
  const guarded = isLeadOnlySession() ? replaceCallDisclaimer(checked) : checked;
  if (guarded !== text) response.content = guarded;
  return response;
}
