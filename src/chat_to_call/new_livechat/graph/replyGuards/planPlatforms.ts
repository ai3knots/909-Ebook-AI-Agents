import { PLAN_PLATFORMS } from '@/lib/publishingPlans';

/**
 * Last check before a reply reaches the author: a plan must never be promised a platform it does not publish on
 * (seen live: Apple Books and Google Play listed under the Nationwide plan).
 */
export type GuardedPlan = 'kickstarter' | 'nationwide' | 'global';

const PLATFORM = '(?:Amazon(?:\\s+(?:Kindle|KDP))?|Ingram\\s*Spark|Barnes\\s*(?:&|and)\\s*Noble|Kobo|Walmart|Apple\\s+Books|iBooks|Google\\s+Play(?:\\s+Books)?|Google\\s+Books|Books\\s*Express|Draft\\s*2\\s*Digital|Chapters\\s*Indigo)';
/** A run of platform names such as "Amazon, Barnes & Noble, and Apple Books". */
const PLATFORM_RUN = new RegExp(`${PLATFORM}(?:(?:\\s*,\\s*(?:and\\s+|&\\s+)?|\\s+and\\s+|\\s+&\\s+)${PLATFORM})*`, 'gi');

const GLOBAL_ONLY = /apple\s+books|ibooks|google\s+(?:play|books)|books\s*express|draft\s*2\s*digital|chapters\s*indigo/i;
const BEYOND_AMAZON = new RegExp(`${GLOBAL_ONLY.source}|ingram\\s*spark|barnes|kobo|walmart`, 'i');
const NOT_ALLOWED: Record<GuardedPlan, RegExp | null> = { kickstarter: BEYOND_AMAZON, nationwide: GLOBAL_ONLY, global: null };
const CORRECT_LIST: Record<GuardedPlan, string> = {
  kickstarter: 'Amazon',
  nationwide: PLAN_PLATFORMS.nationwide.full.replace(/^[^(]*\(|\)$/g, '').replace(/, (?=[^,]+$)/, ', and '),
  global: '',
};

const PLAN_NAME = /\b(kickstarter|amazon publishing plan|nationwide(?=\s+(?:publishing|ghostwriting|plan))|global(?=\s+(?:publishing|ghostwriting|plan)))/gi;
/** Sentences that are asking, comparing or saying what is NOT included are left as written. */
const LEAVE_ALONE = /\?\s*$|\b(not|isn't|doesn't|without|only (?:on|with|in)|upgrade|instead|unlike)\b/i;

const toPlan = (name: string): GuardedPlan =>
  /nationwide/i.test(name) ? 'nationwide' : /global/i.test(name) ? 'global' : 'kickstarter';

function correctSentence(sentence: string, plan: GuardedPlan | null): string {
  const banned = plan && NOT_ALLOWED[plan];
  if (!banned || LEAVE_ALONE.test(sentence)) return sentence;
  return sentence.replace(PLATFORM_RUN, (run) => (banned.test(run) ? CORRECT_LIST[plan] : run));
}

/** `current` is the plan under discussion before this reply; it applies until the reply names one itself. */
export function correctPlanPlatforms(reply: string, current: GuardedPlan | null): string {
  const named = [...new Set([...reply.matchAll(PLAN_NAME)].map((m) => toPlan(m[1])))];
  let plan: GuardedPlan | null = named.length === 1 ? named[0] : named.length ? null : /\bplan\b/i.test(reply) ? current : null;
  return reply
    .split(/((?<=[.!?])\s+|\n+)/)
    .map((part) => {
      const here = [...new Set([...part.matchAll(PLAN_NAME)].map((m) => toPlan(m[1])))];
      if (here.length > 1) return part;
      if (here.length === 1) plan = here[0];
      return correctSentence(part, plan);
    })
    .join('');
}

export function planFromName(name: string | null | undefined): GuardedPlan | null {
  return name ? toPlan(name) : null;
}
