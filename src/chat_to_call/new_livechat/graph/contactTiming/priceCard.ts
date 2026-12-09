import type { BaseMessage } from '@langchain/core/messages';
import { extractMessageText, type LiveChatVisitorIntent } from '../state';
import type { SessionStateAnalysis } from '../sessionAnalyzer';
import { asksPriceNow } from './priceWanted';
import { priceAnswerRule } from './priceAnswer';


/** Any plain price question ("just tell me how much", "what does it cost?"), not only the narrow phrasings. */
const PRICE_QUESTION = /\b(price|prices|pricing|cost|costs|how much|fees?|charges?)\b/i;

/**
 * Pricing in chat is discouraged: a price question gets the range ($399 to $2,999 per book) and an invite to a
 * quick call, where the exact figure is gone over. The price is NEVER offered in exchange for contact details.
 * PRICE: they ask the price and we have no lead. LEAVING: they are going without one.
 * DELIVER: they just gave a number or email after asking the price: invite the call, still no exact figure.
 */
export type PriceCard = 'PRICE' | 'LEAVING' | 'GOODBYE' | 'DELIVER' | null;

/** A departing visitor gets this many tries for the lead before a plain goodbye. */
const LEAVING_ATTEMPTS = 2;
type LeavingSignal = { leavingMessages: string[]; latestMessageIsLeaving: boolean } | null | undefined;

const CONTACT_ASK_REGEX = /\b(e-?mail|phone number|best number|your number|number to reach|your details|your info)\b/i;

/** Did our reply just before the latest visitor message ask for contact? */
export function askedInLastReply(messages: BaseMessage[]): boolean {
  const types = messages.map((m) => m._getType());
  const humanAt = types.lastIndexOf('human');
  const previousHumanAt = types.slice(0, humanAt).lastIndexOf('human');
  return messages
    .slice(previousHumanAt + 1, humanAt)
    .some((m) => m._getType() === 'ai' && CONTACT_ASK_REGEX.test(extractMessageText(m)));
}

export function detectPriceCard(
  s: SessionStateAnalysis,
  messages: BaseMessage[],
  intent: LiveChatVisitorIntent,
  timing?: LeavingSignal
): PriceCard {
  if (intent === 'ASKING_IF_BOT_OR_AI' || s.incompleteEmailHandle) return null;
  if (s.hasEmail || s.hasPhone) {
    return s.lastTurnHasContact && s.priceWanted && s.priceAskCount > 0 && !s.singlePlanPriceAlreadyGiven ? 'DELIVER' : null;
  }
  if (s.userExplicitlyAskingPricingOrBudget || asksPriceNow(s.lastHumanText) || PRICE_QUESTION.test(s.lastHumanText)) {
    // A cold first publishing price question, before we know anything about the book, keeps its own opening flow (it gives the range).
    const cold = !s.isMarketingFlow && !s.genreAnswered && s.priceAskCount < 2 && s.contactAskTurnCount === 0;
    return cold ? null : 'PRICE';
  }
  const leaving = Boolean(timing?.latestMessageIsLeaving) || s.userLeavingOrDeparting || intent.startsWith('DEPARTING');
  const visitorTurns = messages.filter((m) => m._getType() === 'human').length;
  if (!leaving || visitorTurns < 2) return null;
  return Math.max(timing?.leavingMessages.length ?? 1, 1) <= LEAVING_ATTEMPTS ? 'LEAVING' : 'GOODBYE';
}

function leavingDirective(s: SessionStateAnalysis, secondTry: boolean): string {
  const offer = secondTry
    ? 'This is the one final try: ask ONLY for their email, in clearly different words, so you can send a short plan summary for them to look at while they browse or think (never promise prices in it). Your reply MUST end with that question; a goodbye without it is wrong.'
    : 'Invite them to a quick call at a time that suits them, where we can go over their plan together, and ask for the best number for it. Never promise a price in return for their details.';
  return `- LAST CARD BEFORE THEY GO (HIGHEST PRIORITY, overrides every "no contact ask" or "just say goodbye" line): They are wrapping up ("${s.lastHumanText}") and we have no email or phone. We must not let them leave without trying. Respect their choice in one short line, then: ${offer} Always end with that one question, warm, no dollar figures.`;
}

/** Said into every price reply: the swap of a price for contact details is forbidden. */
export const NO_PRICE_SWAP_RULE =
  'NEVER offer the price in exchange for contact details ("share your email or phone and I will give you the price", "as a fair swap", "once you share your details I can tell you the exact price"): that wording is forbidden. Our aim is a call, not trading a price for a lead.';

function priceDirective(s: SessionStateAnalysis): string {
  const next = s.lastTurnDeclinedCall
    ? 'They have only just said no to a call: accept it warmly and ask for nothing in this reply.'
    : 'Then, in a separate bubble, invite them to a quick call (right now or a time that suits them) to go over the right plan together. If you need a number to call, ask only for that, as part of setting up the call.';
  return `- PRICE QUESTION (HIGHEST PRIORITY, overrides every price quote, insistence rule or contact ask above): They asked the price ("${s.lastHumanText}").
  • Answer any other part of their message first, briefly, without repeating features you already listed.
  • ${priceAnswerRule(s)}
  • ${next}
  • ${NO_PRICE_SWAP_RULE}`;
}

export function buildPriceCardDirective(s: SessionStateAnalysis, card: Exclude<PriceCard, null>, leavingCount = 1): string[] {
  if (card === 'PRICE') return [priceDirective(s)];
  if (card === 'LEAVING') return [leavingDirective(s, leavingCount >= 2)];
  if (card === 'GOODBYE') {
    return ['- GOODBYE (HIGHEST PRIORITY): You have already asked as they were leaving. Close warmly in one line, no question and no ask.'];
  }
  return [
    `- CONTACT SHARED AFTER A PRICE QUESTION (HIGHEST PRIORITY): Call "validate_and_save_lead" and thank them. ${priceAnswerRule(s)} Then invite them to a quick call, right now or at a time that suits them. If Explicit Immediate Call Consent is YES also call "trigger_new_live_outbound_call" (say you are calling only if it succeeds). ${NO_PRICE_SWAP_RULE}`,
  ];
}

/** Space between asks: we asked in our last reply, so this ordinary message just gets an answer. */
export function needsBreathingSpace(
  s: SessionStateAnalysis,
  messages: BaseMessage[],
  intent: LiveChatVisitorIntent,
  timing: { visitorWantsContactNow: boolean } | null | undefined
): boolean {
  if (!timing || timing.visitorWantsContactNow || intent !== 'NORMAL_CONVERSATION') return false;
  if (s.hasEmail || s.hasPhone || s.userLeavingOrDeparting || s.incompleteEmailHandle) return false;
  return askedInLastReply(messages);
}
