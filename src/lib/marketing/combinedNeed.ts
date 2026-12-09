import { PUBLISHING_PLANS } from '@/lib/publishingPlans';
import { scanPublishingMentions } from '@/lib/chatToCall/pricing/publishingMentions';

/** Publishing and marketing are sold separately, so an author who needs both must hear both prices. */
export const PUBLISHING_PRICE_LINE =
  'Publishing plans (separate from marketing): Kickstarter $699 (Amazon only), Nationwide $999 (5 major platforms), Global $1,799 (10 global platforms)';

const COMPANY_NAME = /marketing (?:and|&) publishing house(?: llc)?/gi;
const ALREADY_PUBLISHED = /\balready published\b|\bpublished (?:book|memoir|novel|history|author's book)\b|\bis on amazon\b/i;
const NEEDS_PUBLISHING =
  /first[- ]time author|need[^\n.]{0,30}\b(?:editing|publish\w*)|want[^\n.]{0,30}\bpublish\w*|publish\w*\s*(?:and|\+|&)\s*market\w*|market\w*\s*(?:and|\+|&)\s*publish\w*|not (?:yet )?published/i;

export function needsPublishingToo(chatText: string): boolean {
  const text = chatText.replace(COMPANY_NAME, ' ');
  return !ALREADY_PUBLISHED.test(text) && NEEDS_PUBLISHING.test(text);
}

/** Handover note for an author who needs publishing as well as marketing. */
export function combinedHandoverNote(chatText: string): string {
  const named = scanPublishingMentions(chatText).plan;
  const suggestion = named
    ? ` The publishing plan recommended in chat was the ${PUBLISHING_PLANS[named.tier].title}.`
    : ' NO publishing plan was recommended or priced in chat: never say one was. Ask where they want the book.';
  return `AUTHOR NEEDS BOTH PUBLISHING AND MARKETING. ${PUBLISHING_PRICE_LINE}.${suggestion} Quote the publishing price and the marketing price separately, then the total. Nothing is free.`;
}
