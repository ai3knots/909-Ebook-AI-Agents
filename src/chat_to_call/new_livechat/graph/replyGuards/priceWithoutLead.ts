import { getSessionWording } from '../../sessionBrand';

/** No exact plan price leaves the chat before a call, however the model words it. */
const EXACT_PRICE = /\$\s?(?:559|699|799|999|1,?099|1,?199|1,?299|1,?439|1,?499|1,?799|1,?899)\b/;
/** The call invite added to price replies (per brand: "now or later" vs "a specialist will call"). */
const callInvite = () => getSessionWording().priceCallInvite;
/** "Share your details and I'll give you the price": forbidden, our aim is a call. */
const PRICE_SWAP =
  /fair (?:swap|trade|exchange)|in exchange|(?:share|give|send|leave|drop|provide)[^.?!]{0,70}\b(?:e-?mail|phone|number|contact|details)\b[^.?!]{0,90}\b(?:price|pricing|figure|cost|quote|breakdown)|\b(?:price|pricing|figure|cost|quote)\b[^.?!]{0,70}\b(?:once|as soon as|if|when|after) you (?:share|give|send|leave|drop|provide)/i;
/** Any invite to talk by phone, worded as a call or not ("quick phone chat", "ring you"). */
const INVITES_CALL = /\b(?:call|phone|ring you|hop on)\b/i;

const sentencesOf = (reply: string) => reply.split(/\n\s*\n+/).map((bubble) => bubble.split(/(?<=[.!?])\s+/));
const joinSentences = (bubbles: string[][]) => bubbles.map((b) => b.join(' ').trim()).filter(Boolean).join('\n\n');

/** A price reply always moves toward a call. */
export function ensureCallInvite(reply: string): string {
  return INVITES_CALL.test(reply) ? reply : [reply, callInvite()].filter(Boolean).join('\n\n');
}

/** The bare contact question that closes a swap ("What are your best contact details?"). */
const CONTACT_QUESTION = /\b(?:contact details|your (?:best |direct )?(?:e-?mail|phone|number|details))\b[^?]*\?\s*$/i;

/** Removes every sentence that trades the price for contact details, and the contact question that follows it. */
export function dropPriceSwap(reply: string): string {
  if (!PRICE_SWAP.test(reply)) return reply;
  let removed = false;
  const kept = sentencesOf(reply).map((bubble) =>
    bubble.filter((sentence) => {
      if (PRICE_SWAP.test(sentence)) return !(removed = true);
      return !(removed && CONTACT_QUESTION.test(sentence));
    })
  );
  return joinSentences(kept);
}

/** "$399 to $2,999", "$699 to $1,199": a range is not an exact price. */
const ANY_RANGE = /\$\s?\d[\d,]*\s*(?:to|-|–|and)\s*\$\s?\d[\d,]*/g;
const hasExactPrice = (text: string) => EXACT_PRICE.test(text.replace(ANY_RANGE, ' '));

export function withholdExactPrices(reply: string): string {
  if (!hasExactPrice(reply) && !PRICE_SWAP.test(reply)) return reply;
  const kept = dropPriceSwap(joinSentences(sentencesOf(reply).map((b) => b.filter((s) => !hasExactPrice(s)))));
  return INVITES_CALL.test(kept) ? kept : [kept, callInvite()].filter(Boolean).join('\n\n');
}

/** A price question always gets the range, even if the model only talked about a call. */
export function ensurePriceRange(reply: string, rangeLine: string): string {
  return new RegExp(ANY_RANGE.source).test(reply) ? reply : [rangeLine, reply].filter(Boolean).join('\n\n');
}
