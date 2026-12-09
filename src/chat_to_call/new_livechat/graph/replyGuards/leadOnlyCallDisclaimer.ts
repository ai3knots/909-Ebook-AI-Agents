/**
 * Lead-only brands: the chat must not explain that it "can't place calls from the chat" (it sounds
 * like a bot). Any sentence saying so is replaced with the plain call-back promise.
 */
const CALL_DISCLAIMER =
  /\b(?:can(?:no|')t|could(?:n't| not)|do(?:n't| not)|am not able to|unable to|not able to)\b[^.?!]{0,40}\b(?:place|make|dial|initiate)\b[^.?!]{0,40}\bcalls?\b/i;
const CALLBACK_LINE = 'One of our publishing specialists would be glad to give you a call.';

const sentencesOf = (bubble: string) => bubble.split(/(?<=[.!?])\s+/);

export function replaceCallDisclaimer(reply: string): string {
  if (!CALL_DISCLAIMER.test(reply)) return reply;
  return reply
    .split(/\n\s*\n+/)
    .map((bubble) =>
      sentencesOf(bubble)
        .map((sentence) => (CALL_DISCLAIMER.test(sentence) ? CALLBACK_LINE : sentence))
        .join(' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n\n');
}
