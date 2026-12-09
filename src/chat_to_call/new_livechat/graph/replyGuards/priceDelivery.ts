import { ALL_PLANS, activeKeys, entryPlan } from '@/lib/marketing/catalog';
import type { MarketingTierKey } from '@/lib/marketing/types';
import { PUBLISHING_PLANS, PLATFORM_REACH_QUESTION, type PublishingPlanKey } from '@/lib/publishingPlans';

/**
 * The price an author gets right after sharing their details is composed here, not by the model: one recommended
 * plan per service, correct totals, no wall of every price we have.
 */
const PUBLISHING_PRICE: Record<PublishingPlanKey, number> = { kickstarter: 699, nationwide: 999, global: 1799 };

export interface DeliveryInput {
  marketing: boolean;
  marketingTier: MarketingTierKey | null;
  needsPublishing: boolean;
  /** Plan already recommended in chat, e.g. "Nationwide Publishing Plan", or a ghostwriting plan. */
  recommendedPlan: string | null;
  ghostwritingPrice: string | null;
  visitorText: string;
}

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/** The publishing plan chat recommended, else the one matching where they said they want the book. */
export function pickPublishingPlan(recommendedPlan: string | null, visitorText: string): PublishingPlanKey | null {
  const source = recommendedPlan || visitorText;
  if (/global|world ?wide|international/i.test(source)) return 'global';
  if (/nationwide|multiple|barnes|everywhere|other platforms/i.test(source)) return 'nationwide';
  return /kickstarter|amazon/i.test(source) ? 'kickstarter' : null;
}

function marketingSummary(input: DeliveryInput): string {
  const pick = ALL_PLANS[input.marketingTier ?? entryPlan().id];
  const others = activeKeys().filter((k) => k !== pick.id).map((k) => ALL_PLANS[k]);
  const alternative = others.length
    ? ` (${others.map((p) => `the ${p.durationMonths}-month option is ${p.priceLabel}`).join(', ')})`
    : '';
  const line = `For marketing I recommend ${pick.name} at ${pick.priceLabel}${alternative}.`;
  if (!input.needsPublishing) return line;

  const key = pickPublishingPlan(input.recommendedPlan, input.visitorText);
  if (!key) return `${line} Publishing is separate and depends on where you want the book. ${PLATFORM_REACH_QUESTION}`;
  const total = pick.minPrice === pick.maxPrice ? `, so ${money(pick.minPrice + PUBLISHING_PRICE[key])} for both` : '';
  return `${line} Publishing is separate: the ${PUBLISHING_PLANS[key].title} is ${money(PUBLISHING_PRICE[key])}${total}.`;
}

const GHOSTWRITING_PLAN: Record<PublishingPlanKey, string> = {
  kickstarter: 'Ghostwriting + Amazon Publishing Plan',
  nationwide: 'Nationwide Ghostwriting + Publishing Plan',
  global: 'Global Ghostwriting + Publishing Plan',
};

/** A ghostwriting author is only ever quoted a ghostwriting tier, never a publishing-only price. */
export function pickGhostwritingPlan(recommendedPlan: string | null, visitorText: string): string | null {
  if (recommendedPlan) return recommendedPlan;
  const key = pickPublishingPlan(null, visitorText);
  return key ? GHOSTWRITING_PLAN[key] : null;
}

/** Null when there is no single plan to quote yet (the model's reply then stands). */
export function buildPriceSummary(input: DeliveryInput): string | null {
  if (input.marketing) return marketingSummary(input);
  if (input.ghostwritingPrice && input.recommendedPlan) {
    return `The ${input.recommendedPlan} is ${input.ghostwritingPrice}, a one-time fee per book.`;
  }
  const key = pickPublishingPlan(input.recommendedPlan, input.visitorText);
  return key ? `The ${PUBLISHING_PLANS[key].title} is ${money(PUBLISHING_PRICE[key])}, a one-time fee per book.` : null;
}

const DETAIL = /\$|\bplans?\b|social media|blog|articles?|isbn|trailer|platforms|optimi[sz]ation|\btotal\b/i;

/** Keeps the model's short human lines (thanks, calling now) and replaces everything about prices and plans. */
export function replaceWithSummary(reply: string, summary: string): string {
  const human = reply
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s && !DETAIL.test(s))
    .slice(0, 2);
  const statements = human.filter((s) => !s.endsWith('?')).join(' ');
  // The price comes before any follow-up question, and the reply asks only one thing.
  const question = summary.includes('?') ? '' : human.find((s) => s.endsWith('?')) ?? '';
  return [statements, [summary, question].filter(Boolean).join(' ')].filter(Boolean).join('\n\n');
}
