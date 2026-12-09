import { PLATFORM_PLAN_MATCH_RULE } from '@/lib/publishingPlans';
import type { LiveChatVisitorIntent } from '../state';
import type { SessionStateAnalysis } from '../sessionAnalyzer';

/**
 * There is little to discuss in chat once a plan comes up, so that is the moment to get the lead.
 * Never applies after a decline (see resolveContactMove) or once we have an email / phone.
 */
export type LeadMoment = 'PLAN' | null;

const PLAN_MENTION_REGEX = /\b(kickstarter|nationwide|global)\b[\s\S]{0,60}\bplan\b/i;
const CONTACT_ASK_REGEX = /\b(e-?mail|phone number|best number|number to reach)\b/i;
const TRUST_QUESTION_REGEX = /\b(scam\w*|legit\w*|company|trustpilot|reviews?|who are you|about you)\b/i;

/** True while no contact ask has been made at or after the first time a plan was put in front of them. */
function planStillNeedsAsk(aiTexts: string[], aboutToRecommend: boolean): boolean {
  const first = aiTexts.findIndex((t) => PLAN_MENTION_REGEX.test(t));
  if (first < 0) return aboutToRecommend;
  return !aiTexts.slice(first).some((t) => CONTACT_ASK_REGEX.test(t));
}

export function detectLeadMoment(s: SessionStateAnalysis, aiTexts: string[], intent: LiveChatVisitorIntent): LeadMoment {
  const blocked =
    intent !== 'NORMAL_CONVERSATION' ||
    s.hasEmail || s.hasPhone || s.contactExplicitlyRefused ||
    s.userLeavingOrDeparting || s.incompleteEmailHandle || s.userAskingAboutCallStatus ||
    s.isMarketingFlow; // marketing has its own call-first price rules
  if (blocked) return null;

  if (s.userExplicitlyAskingPricingOrBudget) return null; // price questions are handled by priceCard
  if (!s.contactHookUnlocked || TRUST_QUESTION_REGEX.test(s.lastHumanText)) return null;
  // No plan until we know where they want the book (a goal or deadline alone is not enough).
  const aboutToRecommend = s.reachKnown || Boolean(s.specificPlanSuggested);
  return planStillNeedsAsk(aiTexts, aboutToRecommend) ? 'PLAN' : null;
}

export function buildLeadFirstDirective(s: SessionStateAnalysis): string[] {
  const plan = s.specificPlanSuggested
    ? `they have the ${s.specificPlanSuggested} in front of them; answer what they just said about it without repeating details already sent`
    : `recommend the single best-fit plan by name with only 2 or 3 highlights that matter to them, not the whole feature list (${s.isGhostwritingFlow ? 'the Ghostwriting + Publishing tier matching their goals' : PLATFORM_PLAN_MATCH_RULE})`;
  return [
    `- PLAN + LEAD DIRECTIVE (HIGHEST PRIORITY, replaces any "does this plan cover everything" fit question above):
  • Bubble 1: ${plan}. Include editing / proofreading and the cover design, so they do not have to ask. No dollar figures.
  • Bubble 2: ask for their email and phone number, in your own words, with a concrete reason tied to this plan (the full breakdown for their book; do not mention price or pricing). This is the only question.`,
  ];
}
