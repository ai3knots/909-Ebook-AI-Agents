/** A departing author with no email or phone is always asked; this adds the question if the model only said goodbye. */
const ASKS_CONTACT = /\b(your|an?)\s+(?:(?:best|direct|quick)\s+)?(e-?mail|phone|number)\b/i;
const TRAILING_FAREWELL = /\s*(?:have a (?:wonderful|great|good|nice|lovely)[^.!?]*|goodbye|bye for now)[.!]*\s*$/i;

const FIRST_TRY =
  'Before you go, could you leave me your best number? I would love to set up a quick call at a time that suits you to go over your plan together.';
const FIRST_TRY_NO_PRICE =
  'Before you go, could you leave me your email or phone number? I will send you a short plan summary, so you can think it over in your own time.';
const SECOND_TRY =
  'One last thing before you head off: what is the best email to send the plan summary to, so you have it while you look around?';

export const asksForVisitorContact = (reply: string) => ASKS_CONTACT.test(reply);

export function ensureLeavingAsk(reply: string, attempt: number, askedPrice = true): string {
  if (asksForVisitorContact(reply)) return reply;
  const farewell = reply.replace(TRAILING_FAREWELL, '').trim();
  const ask = attempt >= 2 ? SECOND_TRY : askedPrice ? FIRST_TRY : FIRST_TRY_NO_PRICE;
  return farewell ? `${farewell}\n\n${ask}` : ask;
}
