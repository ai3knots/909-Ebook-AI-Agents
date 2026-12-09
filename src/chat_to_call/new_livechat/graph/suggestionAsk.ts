/**
 * "What do you suggest?" is a question, not an answer: Alex gives the advice first, in his own words, and
 * never reads it as the author having said something they did not.
 */
const ASKS_SUGGESTION =
  /\b(?:what(?:'?s| is| are)? (?:your|ur|you) (?:suggest\w*|recomm?end\w*|advi[cs]e|opinion)|(?:you|u) (?:suggest|recomm?end|advi[cs]e|tell me|decide|choose)|sug+est (?:me|us)|recomm?end (?:me|us)|which (?:one )?(?:is|would be) better|what (?:should|would) (?:i|you) (?:do|choose|pick|go with)|need (?:your )?(?:suggestion|advice|guidance)|guide me)\b/i;
const MENTIONS_PLATFORM = /\b(ama[zo]{1,3}n|kindle|plate?forms?|stores?|everywhere|world ?wide|global\w*)\b/i;
const ASKED_PLATFORM = /amazon[^?]{0,80}(?:platforms|stores|retailers)|which (?:platforms|stores)/i;
const ASKED_EDITING = /\b(edit\w*|proofread\w*|cover|format\w*|design)\b[^?]{0,120}\?/i;

export type SuggestionTopic = 'platform' | 'editing' | 'general';

/** nextQuestion: the book question still open, used when our last message asked nothing. */
export function suggestionTopic(lastHumanText: string, lastAIText: string, nextQuestion = ''): SuggestionTopic | null {
  if (!ASKS_SUGGESTION.test(lastHumanText)) return null;
  if (MENTIONS_PLATFORM.test(lastHumanText) || ASKED_PLATFORM.test(lastAIText)) return 'platform';
  if (ASKED_EDITING.test(lastAIText)) return 'editing';
  if (lastAIText.includes('?')) return 'general';
  if (ASKED_PLATFORM.test(nextQuestion)) return 'platform';
  return ASKED_EDITING.test(nextQuestion) ? 'editing' : 'general';
}

const ADVICE: Record<SuggestionTopic, string> = {
  platform:
    'Recommend publishing on multiple platforms (Amazon plus the other major retailers such as Barnes & Noble and Apple Books), with one short reason tied to their book: more readers can find it, which matters most for a first-time author. Treat this as their platform answer: never ask the Amazon-only-or-multiple-platforms question again.',
  editing:
    'Recommend that our team handles the professional editing, custom cover design and formatting, with one short reason tied to their book (a polished, print-ready result). They have NOT said the book is edited, formatted or ready: never say or imply it is.',
  general:
    'Give your honest recommendation on what they just asked about, with one short reason tied to their book.',
};

export function buildSuggestionDirective(topic: SuggestionTopic, lastHumanText: string): string[] {
  return [
    `- ASKED FOR YOUR SUGGESTION (DO THIS FIRST): The author asked for your advice ("${lastHumanText}"). Open your reply with the suggestion itself, in your own words, before any other question. ${ADVICE[topic]} Never answer a request for advice with another question only, and never claim they told you something they did not. After the suggestion you may ask the next open question.`,
  ];
}
