/** An author who said the book is already illustrated is never asked whether the illustrations are ready. */
const SAID_ILLUSTRATED = /\b(fully|already) illustrated\b|\billustrations? (?:are |is )?(?:already )?(?:done|finished|complete\w*|ready)\b|\bdone with (?:the )?illustrations?\b/i;
const ASKS_ILLUSTRATIONS = /\billustrations?\b[^?]{0,60}\b(?:finished|ready|done|complete\w*)\b[^?]*\?|\bneed\b[^?]{0,60}\billustrations?\b[^?]*\?/i;
const PAGES_QUESTION = 'How many pages or illustrated spreads does your book have?';

export function dropAnsweredIllustrationAsk(reply: string, visitorText: string): string {
  if (!SAID_ILLUSTRATED.test(visitorText) || !ASKS_ILLUSTRATIONS.test(reply)) return reply;
  const kept = reply
    .split(/\n\s*\n+/)
    .map((bubble) => bubble.split(/(?<=[.!?])\s+/).filter((s) => !ASKS_ILLUSTRATIONS.test(s)).join(' ').trim())
    .filter(Boolean)
    .join('\n\n');
  if (/\b\d+\s*(?:pages?|spreads?)\b/i.test(visitorText)) return kept || reply;
  return [kept, PAGES_QUESTION].filter(Boolean).join('\n\n');
}
