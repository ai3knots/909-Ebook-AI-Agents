import type { ContactTiming } from './judgeContactTiming';

/**
 * Prices are only spoken when the author wants one: they are asking or talking about money now, or they are
 * handing over the details we asked for in exchange for the exact price. Sharing a lead is not a price request.
 */
const ASKS_PRICE_NOW = /\bhow much\b[\s\S]{0,30}\b(is|cost|charge|pay|plan|package|nationwide|kickstarter|global|that|it)\b|\bthe cost\b/i;

/** Used only when the LLM judgement is unavailable. */
const PROMISED_PRICE = /\bexact (?:price|pricing)\b/i;

export function isPriceWanted(opts: {
  keywordAsking: boolean;
  lastHumanText: string;
  lastAIText: string;
  timing: ContactTiming | null | undefined;
}): boolean {
  if (opts.keywordAsking || ASKS_PRICE_NOW.test(opts.lastHumanText)) return true;
  return opts.timing ? Boolean(opts.timing.visitorWantsPriceNow) : PROMISED_PRICE.test(opts.lastAIText);
}

export const asksPriceNow = (text: string) => ASKS_PRICE_NOW.test(text);

export const NO_UNASKED_PRICE_RULE =
  '- NO UNASKED PRICE (HIGHEST PRIORITY, overrides every price, discount or "share the pricing" line above): The author is not asking about money right now. Say no dollar figure, range or discount, and do not offer or dangle pricing as a reason for anything. If they just shared contact details, thank them, save them, and ask only whether now suits for a quick call or which day, time and time zone works.';
