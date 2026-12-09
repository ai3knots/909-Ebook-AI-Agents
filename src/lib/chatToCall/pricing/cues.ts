import type { ServiceTrack } from '../types';

export const AUDIOBOOK_CUE_REGEX =
  /\b(audio\s*books?|audible|acx|human\s*narrat(?:ed|or|ion)|ai\s*(?:generated|narrat(?:ed|or|ion)|recorded|voice)\s*(?:audio\s*book)?|audio\s*version|narrate\s*my\s*book|voice\s*over)\b/i;

export const GHOSTWRITING_CUE_REGEX =
  /\b(ghostwrit\w*|someone\s+(?:who|that|to)\s+(?:can\s+)?writ(?:e|es)\b|(?:need|want|looking\s+for|hire)\s+(?:a\s+|an\s+)?(?:writer|ghostwriter|team|agency)\s+(?:who\s+|to\s+)?writ(?:e|es)\b|(?:can\s+you|could\s+you|will\s+you|want\s+you\s+to)\s+writ(?:e|ing)\s+(?:a\s+|my\s+|the\s+|our\s+)?(?:book|biography|memoir|autobiography|novel|story|ebook)|writ(?:e|ing)\s+(?:my|the|a)\s+(?:book|biography|memoir|autobiography|novel|story)\s+(?:for\s+me|and\s+publish)|write my book|write for me|need a writer|help me write|idea only|ideas only|idea_only|ideas in right now|haven'?t written|nothing written|starting from scratch|stuck in writing|writer'?s block|take my script|complete my (?:book|script|draft)|turn (?:my |her |his |their )?(?:ideas?|notes?|memories?|story) into a (?:complete )?book)\b|\$1,?099\b|\$1,?299\b|\$1,?499\b|\$1,?899\b/i;

export const MARKETING_CUE_REGEX =
  /\b(book marketing|marketing services|already published|promote my (?:published )?book|marketing and distribution|marke?t[a-z]{0,4}ing\s+and\s+publishing|publishing\s+and\s+marke?t[a-z]{0,4}ing|marketing\s*(?:plan|plans|bundle|bundles)|customi[sz]ed\s*marketing|marketing\s+(?:for|of)\s+(?:my|the|a|our)\b|starter\s*(?:bundle|marketing)|silver\s*marketing|gold\s*marketing|google\s*knowledge\s*panel|amazon\s*bestseller|video\s*trailer|500\s*news|fox\s*news|ny\s*times)\b/i;

export const DEPOSIT_CUE_REGEX = /deposit\b|\$100\b|\$150\b|\$200\b/i;

export const EXPLICIT_PUB_PRICE_REGEX = /\$(?:399|559|699|799|999|1,?439|1,?799)\b/;

/**
 * The Starter marketing bundle range ($1,499-$1,999) shares its low end with a ghostwriting price.
 * Strip it before testing GHOSTWRITING_CUE_REGEX so a marketing chat is never misrouted to ghostwriting.
 */
export function stripMarketingStarterRange(text: string): string {
  return text.replace(/\$1,?499\s*(?:-|–|—|to)\s*\$?1,?999/gi, ' ');
}

/** Appends initial-deposit / installment continuity context when discussed in chat. */
export function appendDepositNote(note: string, hasDeposit: boolean): string {
  if (!hasDeposit) return note;
  return `${note} (Note: Author also discussed flexible initial deposit / installment arrangements from $100 in chat).`;
}

/** Resolves the ElevenLabs workflow service track from full chat history. */
export function detectServiceTrack(
  fullChatText: string,
  hasPublishingOnlyQuote: boolean
): ServiceTrack {
  if (AUDIOBOOK_CUE_REGEX.test(fullChatText)) return 'audiobook';
  if (GHOSTWRITING_CUE_REGEX.test(stripMarketingStarterRange(fullChatText))) return 'ghostwriting';
  if (!hasPublishingOnlyQuote && MARKETING_CUE_REGEX.test(fullChatText)) return 'marketing';
  return 'publishing';
}
