import type { ContactTiming } from './judgeContactTiming';

/**
 * NORMAL: the usual flow decides.
 * ANSWER_ONLY: the author declined (or passed over an invite); answer them and ask for no contact / call.
 * KEEP_IN_TOUCH: the one softer "in case the chat drops" ask, after the answer.
 */
export type ContactMove = 'NORMAL' | 'ANSWER_ONLY' | 'KEEP_IN_TOUCH';

/**
 * The LLM decides WHEN to ask again (no fixed turn count). Code only holds the hard limits:
 * never ask in reply to a "no", only one more ask after the first, none after a second "no" or once we have the lead.
 */
export function resolveContactMove(
  timing: ContactTiming | null | undefined,
  facts: { keywordDeclinedNow: boolean; contactGiven: boolean; askingPrice: boolean }
): ContactMove {
  if (!timing) return facts.keywordDeclinedNow ? 'ANSWER_ONLY' : 'NORMAL';
  if (timing.visitorWantsContactNow) return 'NORMAL';
  const declines = timing.declineMessages.length;
  if (declines === 0) {
    // An invite they passed over is not repeated until the moment is right (price questions keep their own flow).
    const passedOver = timing.advisorAskCount > 0 && !facts.contactGiven && !facts.askingPrice;
    return passedOver && !timing.goodMomentToAskAgain ? 'ANSWER_ONLY' : 'NORMAL';
  }
  if (facts.contactGiven || timing.latestMessageDeclines) return 'ANSWER_ONLY';
  if (declines >= 2 || timing.askedAgainSinceFirstDecline) return 'ANSWER_ONLY';
  return timing.goodMomentToAskAgain ? 'KEEP_IN_TOUCH' : 'ANSWER_ONLY';
}

/** Applies the judgement on top of the keyword-scanned refusal signals. */
export function applyContactTiming(
  keyword: { contactExplicitlyRefused: boolean; lastTurnDeclinedCall: boolean; contactAskTurnCount: number; contactGiven: boolean; askingPrice: boolean },
  timing: ContactTiming | null | undefined
) {
  const contactMove = resolveContactMove(timing, {
    keywordDeclinedNow: keyword.lastTurnDeclinedCall,
    contactGiven: keyword.contactGiven,
    askingPrice: keyword.askingPrice,
  });
  if (!timing) {
    return {
      contactMove,
      contactExplicitlyRefused: keyword.contactExplicitlyRefused,
      lastTurnDeclinedCall: keyword.lastTurnDeclinedCall,
      contactAskTurnCount: keyword.contactAskTurnCount,
    };
  }
  const open = timing.visitorWantsContactNow;
  return {
    contactMove,
    contactExplicitlyRefused: !open && (keyword.contactExplicitlyRefused || timing.declineMessages.length > 0),
    lastTurnDeclinedCall: !open && timing.latestMessageDeclines,
    contactAskTurnCount: Math.max(keyword.contactAskTurnCount, timing.advisorAskCount),
  };
}
