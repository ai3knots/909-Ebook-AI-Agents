/**
 * Reads what the CHAT ADVISOR actually said about Publishing-Only plans, so the call handover never
 * invents a plan, price or discount. Pure, dependency-free (works on the lowercased handover text).
 *  - only advisor lines count (an author typing "$399?" is never an offer)
 *  - the general ballpark range ("$399 to $2,999 per book") is kept as context but is NOT a quote
 *  - a message listing several plans is a comparison, not a recommendation
 *  - the latest discounted figure wins; otherwise the latest single-plan quote or recommendation
 */
export type PublishingTierKey = 'kickstarter' | 'nationwide' | 'global';

export interface PublishingMentions {
  /** Latest discounted figure the advisor quoted (20% off or courtesy rate). */
  discount: { tier: PublishingTierKey; price: string; courtesy: boolean } | null;
  /** Latest plan the advisor quoted at its standard price, or recommended without a price. */
  plan: { tier: PublishingTierKey; pricedAtStandard: boolean } | null;
  rangeShared: boolean;
  /** Advisor said a 20% courtesy discount can be approved, without giving a figure. */
  discountMentioned: boolean;
}

const BALLPARK_RANGE_REGEX =
  /(?:from\s+)?\$?399\s*(?:-|–|—|to|and(?:\s+range)?\s+up\s+to)\s*\$?2,?999(?:\s*(?:per|a)\s+book)?/gi;

/** "$799" or "799 dollars", but never the tail of a bigger amount like "$1,799". */
const dollars = (n: string) => new RegExp(`(?:\\$${n}\\b|(?<![\\d,$])${n}\\s*dollars)`, 'i');

const STANDARD_PRICES: Array<[PublishingTierKey, RegExp]> = [
  ['kickstarter', dollars('699')],
  ['nationwide', dollars('999')],
  ['global', dollars('1,?799')],
];
const DISCOUNT_PRICES: Array<{ tier: PublishingTierKey; price: string; courtesy: boolean; re: RegExp }> = [
  { tier: 'kickstarter', price: '$559', courtesy: false, re: dollars('559') },
  { tier: 'nationwide', price: '$799', courtesy: false, re: dollars('799') },
  { tier: 'global', price: '$1,439', courtesy: false, re: dollars('1,?439') },
  { tier: 'kickstarter', price: '$399', courtesy: true, re: dollars('399') },
];
const PLAN_NAMES: Array<[PublishingTierKey, RegExp]> = [
  ['kickstarter', /\bkick\s*start(?:er)?\b/i],
  ['nationwide', /\bnation\s*wide\b/i],
  ['global', /\bglobal\s+(?:publishing\s+)?plan\b/i],
];
const DISCOUNT_WORDS = /20%|twenty percent|courtesy discount/i;
const AUTHOR_LINE = /^author(?:\s*\([^)]*\))?:/;
const OTHER_SPEAKER_LINE = /^[a-z][a-z.' -]{0,30}:\s/;

export function stripBallparkRange(text: string): string {
  return text.replace(BALLPARK_RANGE_REGEX, ' ');
}

/** Splits "Speaker: text" transcript lines into advisor messages (author lines and their continuations dropped). */
export function advisorMessages(transcript: string): string[] {
  const out: string[] = [];
  let isAuthor = false;
  for (const line of transcript.split('\n')) {
    if (AUTHOR_LINE.test(line)) {
      isAuthor = true;
      continue;
    }
    if (OTHER_SPEAKER_LINE.test(line)) {
      isAuthor = false;
      out.push(line);
    } else if (!isAuthor && out.length) out[out.length - 1] += `\n${line}`;
    else if (!isAuthor) out.push(line);
  }
  return out;
}

const tiersIn = (msg: string, list: Array<[PublishingTierKey, RegExp]>) =>
  [...new Set(list.filter(([, re]) => re.test(msg)).map(([t]) => t))];

function lastDiscountIn(msg: string): PublishingMentions['discount'] {
  let best: PublishingMentions['discount'] = null;
  let bestIdx = -1;
  for (const d of DISCOUNT_PRICES) {
    const idx = msg.search(d.re);
    if (idx > bestIdx) {
      bestIdx = idx;
      best = { tier: d.tier, price: d.price, courtesy: d.courtesy };
    }
  }
  return best;
}

export function scanPublishingMentions(transcript: string): PublishingMentions {
  const result: PublishingMentions = { discount: null, plan: null, rangeShared: false, discountMentioned: false };
  for (const raw of advisorMessages(transcript)) {
    if (stripBallparkRange(raw) !== raw) result.rangeShared = true;
    const msg = stripBallparkRange(raw);
    if (DISCOUNT_WORDS.test(msg)) result.discountMentioned = true;
    const discount = lastDiscountIn(msg);
    if (discount) {
      result.discount = discount;
      continue;
    }
    const priced = tiersIn(msg, STANDARD_PRICES);
    if (priced.length === 1) {
      result.plan = { tier: priced[0], pricedAtStandard: true };
      continue;
    }
    const named = tiersIn(msg, PLAN_NAMES);
    if (priced.length === 0 && named.length === 1) result.plan = { tier: named[0], pricedAtStandard: false };
  }
  return result;
}
