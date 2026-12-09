/**
 * Whether we know WHERE the author wants the book (Amazon only, multiple platforms, worldwide...).
 * A goal such as "published by Christmas" is not an answer, so no plan is recommended on it.
 */
const VOLUNTEERED_REACH =
  /\b(multiple platforms|(?:many|several|all)(?: the)? (?:platforms|stores)|amazon only|only (?:on )?amazon|just amazon|on amazon|world ?wide|internationally|international (?:readers|distribution|reach)|globally|barnes|book ?stores?|apple books|ingram ?spark)\b/i;

const PLATFORM_ASKED = /amazon[^?]{0,80}(?:platforms|stores|retailers)|which (?:platforms|stores)|where (?:do|would) you (?:want|like)[^?]{0,60}\?/i;

/** Loose spellings on purpose: visitors type "amaozn" and "plateform". */
const REACH_REPLY =
  /\b(ama[zo]{1,3}n|kindle|multiple|plate?forms?|world ?wide|global(?:ly)?|international\w*|nationwide|everywhere|both|all|stores?|online|not sure|don'?t know|sug+est\w*|recomm?end\w*|you (?:decide|choose|pick)|up to you|whatever)\b/i;

/** Our own advice on where to publish, and a plain yes to it. */
const OUR_ADVICE = /\b(?:recommend|suggest)\w*[^.?!]{0,100}\b(?:platforms|amazon)\b/i;
const ACCEPTS = /^\s*(?:ok(?:ay)?|yes|yeah|yep|sure|fine|alright|sounds good|go ahead)\b/i;

interface Turn {
  role: 'human' | 'ai';
  text: string;
}

/** True once a message after our platform question answers it. */
function answeredOurQuestion(turns: Turn[]): boolean {
  const askedAt = turns.findIndex((t) => t.role === 'ai' && PLATFORM_ASKED.test(t.text));
  return askedAt >= 0 && turns.slice(askedAt + 1).some((t) => t.role === 'human' && REACH_REPLY.test(t.text));
}

/** How often we have already put the platform question to them. */
export const platformAskCount = (aiTexts: string[]) => aiTexts.filter((t) => PLATFORM_ASKED.test(t)).length;

/** True when they said yes to our advice on where to publish. */
function acceptedOurAdvice(turns: Turn[]): boolean {
  return turns.some((t, i) => {
    if (t.role !== 'human' || !ACCEPTS.test(t.text)) return false;
    const before = turns.slice(0, i);
    const lastHumanAt = before.map((b) => b.role).lastIndexOf('human');
    return before.slice(lastHumanAt + 1).some((b) => OUR_ADVICE.test(b.text));
  });
}

export function isPlatformReachKnown(turns: Turn[], llmSaysKnown?: boolean): boolean {
  if (llmSaysKnown) return true;
  if (turns.some((t) => t.role === 'human' && VOLUNTEERED_REACH.test(t.text))) return true;
  return answeredOurQuestion(turns) || acceptedOurAdvice(turns);
}
