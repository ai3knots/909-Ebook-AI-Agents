import { PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';

/** Hard stop: no plan is put in front of an author before they say where they want the book. */
const PLAN_NAME = /\b(?:kickstarter|nationwide|global|amazon publishing)\b[^.!?\n]{0,40}\bplan\b/i;
const VISITOR_ASKS_PLAN = /\b(kickstarter|nationwide|global|plans?|packages?)\b/i;
const VISITOR_DISPUTES = /\b(when did i|did ?n[o']?t (?:say|ask)|never (?:said|asked)|who said)\b/i;
const QUESTION = `Before I suggest anything, one quick thing: ${PLATFORM_REACH_QUESTION.charAt(0).toLowerCase()}${PLATFORM_REACH_QUESTION.slice(1)}`;

/** Asked this often already, repeating it only traps the chat; the model's own reply goes through. */
const MAX_PLATFORM_ASKS = 2;

/** Comparing all three on request is information, not a recommendation made for them. */
const namesAllPlans = (reply: string) => [/kickstarter/i, /nationwide/i, /global/i].every((r) => r.test(reply));

export function holdPlanUntilPlatformKnown(reply: string, lastHumanText: string, reachKnown: boolean, timesAsked = 0): string {
  if (reachKnown || timesAsked >= MAX_PLATFORM_ASKS) return reply;
  if (!PLAN_NAME.test(reply) || namesAllPlans(reply)) return reply;
  if (VISITOR_ASKS_PLAN.test(lastHumanText) && !VISITOR_DISPUTES.test(lastHumanText)) return reply;
  const lead = reply
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s && !s.endsWith('?') && !/\b(plan|kickstarter|nationwide|global)\b/i.test(s))
    .slice(0, 1)
    .join(' ');
  return [lead, QUESTION].filter(Boolean).join('\n\n');
}
