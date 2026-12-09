import { PLATFORM_PLAN_MATCH_RULE, PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';
import { priceAnswerRule } from './priceAnswer';
import { nextFollowUpTopic } from '../discoveryDepth';
import type { SessionStateAnalysis } from '../sessionAnalyzer';

export const NO_CONTACT_ASK_RULE =
  'NO CONTACT ASK THIS TURN: the author declined or passed over the invite. Do not mention or ask for email, phone, a number, a call, a consultation or "whenever you are ready" in any form.';

export const KEEP_IN_TOUCH_RULE =
  'KEEP-IN-TOUCH ASK (the one softer ask after their earlier "no"): AFTER answering them, add one short second bubble saying in your own words that you would hate to lose them if the chat drops, and ask for their email and phone number so you can reach them, making clear you are happy to keep chatting right here. Do not ask "are you free right now?" and do not reuse your earlier call invitation. Build the sentence from what you two were just discussing.';

function priceFacts(s: SessionStateAnalysis): string {
  if (!s.userExplicitlyAskingPricingOrBudget) return '';
  return ` They asked about price: answer it now without asking for anything in return. ${priceAnswerRule(s)}`;
}

/** They asked the price and have just said no to sharing details: the price is what is on their mind. */
const priceStillWaiting = (s: SessionStateAnalysis) => !s.hasEmail && !s.hasPhone && s.priceAskCount > 0 && s.priceWanted && s.lastTurnDeclinedCall;

const PRICE_WAITING_RULE =
  'They want the price: answer it as said above, as a statement and without any question, and add that the plan details are easiest to go over on a quick call whenever they are comfortable. Never ask for contact details in return for a price. Ask nothing else in this reply.';

function nextStep(s: SessionStateAnalysis, aiTexts: string[]): string {
  if (priceStillWaiting(s)) return '';
  if (!s.contactHookUnlocked && s.nextMissingBookQuestion) {
    return `If it flows naturally, ask this one still-missing topic in your own words: "${s.nextMissingBookQuestion}"`;
  }
  if (!s.specificPlanSuggested && !s.isMarketingFlow && !s.isAudiobookFlow) {
    if (!s.reachKnown) return `Do not recommend a plan yet. If it flows, ask in your own words: "${PLATFORM_REACH_QUESTION}"`;
    return `If you have not recommended a plan yet and they are not asking something else, recommend the single best-fit plan (${s.isGhostwritingFlow ? 'Ghostwriting + Publishing tier matching their goals' : PLATFORM_PLAN_MATCH_RULE}).`;
  }
  const topic = nextFollowUpTopic(aiTexts, s.isMarketingFlow);
  return topic
    ? `Do not let the chat die: after answering, ask ONE easy question about ${topic}.`
    : 'Answer fully; no further discovery question is needed.';
}

/** Replaces every scripted ask / flow directive once the author has declined contact or a call. */
export function buildAfterDeclineDirective(s: SessionStateAnalysis, botDoubt: boolean, botLine: string, aiTexts: string[] = []): string[] {
  const keepInTouch = s.contactMove === 'KEEP_IN_TOUCH';
  const lines = [
    '- HOLD-THE-ASK DIRECTIVE (HIGHEST PRIORITY: overrides every contact ask, call hook, script or price gate in the instructions above):',
    `  • The author ${s.contactExplicitlyRefused ? 'earlier declined' : 'has not taken up'} the call / contact invite, so do not rush it. Latest message: "${s.lastHumanText}". Answer THAT first, directly and helpfully, like a consultant who has time for them.`,
    s.lastTurnDeclinedCall ? '  • They just said no: accept it in a few fresh, relaxed words and carry on helping.' : '',
    `  • ${nextStep(s, aiTexts)}${priceFacts(s)}`,
    `  • ${priceStillWaiting(s) ? PRICE_WAITING_RULE : keepInTouch ? KEEP_IN_TOUCH_RULE : NO_CONTACT_ASK_RULE}`,
    s.lastTurnHasContact
      ? '  • They just shared contact details: save them with "validate_and_save_lead", thank them, and ask for nothing more. Do not push a call.'
      : '',
    s.userLeavingOrDeparting && !keepInTouch
      ? '  • They are leaving: close warmly in one line without a question. You may add that they can leave an email any time if they want the details in writing, unless we already have it.'
      : '',
    botDoubt && botLine ? `  • They doubt you are human: ${botLine}` : '',
    '  • No discount, deposit or installment figure, and no exact plan price unless the price rule above says to give the standard price.',
    '  • Never dial, never offer to email a proposal unasked, and never tell them what they "mentioned earlier" about calls or chat.',
  ];
  return lines.filter(Boolean);
}
