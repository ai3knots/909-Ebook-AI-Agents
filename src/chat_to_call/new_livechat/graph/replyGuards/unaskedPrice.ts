/** Hard stop: when the author is not asking about money, no price, range or discount leaves the chat. */
const MONEY = /\$\s?\d[\d,]*(?:\.\d+)?|\b\d+\s?% (?:off|\w+ discount|discount)|\bdiscount/i;
const PRICE_BAIT = /\s*(?:,?\s*(?:and|plus|with)\s+)?(?:the\s+)?(?:exact\s+)?pricing(?:\s+(?:details|breakdown))?\b/i;
/** Author copies ($3 to $6 each) are a product fact, not a service price. */
const SMALL_FACT = /\bcop(?:y|ies)\b/i;

const amounts = (text: string) => [...text.matchAll(/\d[\d,]*/g)].map((m) => m[0].replace(/,/g, ''));

/** A sentence only echoing figures the author typed (their own budget) is theirs, not our price. */
function isPriceSentence(sentence: string, visitorFigures: Set<string>): boolean {
  if (!MONEY.test(sentence)) return false;
  const quoted = [...sentence.matchAll(/\$\s?(\d[\d,]*)/g)].map((m) => m[1].replace(/,/g, ''));
  if (quoted.length === 0) return /discount|%/i.test(sentence);
  if (SMALL_FACT.test(sentence) && quoted.every((q) => Number(q) < 20)) return false;
  return !quoted.every((q) => visitorFigures.has(q));
}

function stripSentences(bubble: string, visitorFigures: Set<string>): string {
  return bubble
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !isPriceSentence(s, visitorFigures))
    .join(' ')
    .replace(/\bexact plan breakdown and pricing\b/i, 'plan breakdown')
    .trim();
}

export function withholdUnaskedPrices(reply: string, visitorText: string, fallback: string): string {
  const visitorFigures = new Set(amounts(visitorText));
  const kept = reply
    .split(/\n\s*\n+/)
    .map((bubble) => stripSentences(bubble, visitorFigures))
    .filter(Boolean)
    .join('\n\n');
  if (kept === reply.trim()) return reply;
  if (!kept) return fallback;
  return /\?/.test(kept) || !/\?/.test(reply) ? kept : `${kept}\n\n${fallback}`;
}

/** "...so I can send your breakdown and pricing" dangles a price nobody asked for. */
export function dropPriceBait(reply: string): string {
  return reply
    .split(/(?<=[.!?])(\s+)/)
    .map((s) => (/\b(e-?mail|phone|number)\b/i.test(s) ? s.replace(PRICE_BAIT, '') : s))
    .join('');
}
