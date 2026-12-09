/**
 * Deterministic checks on AI-written follow-up text (pure, no imports).
 * The model is never trusted to follow the rules on its own: every draft passes here
 * before it can be stored for sending.
 */

export const FOLLOWUP_MIN_CHARS = 20;
export const FOLLOWUP_MAX_CHARS = 400;

const BANNED_WORDS = ['wonderful', 'exciting', 'fantastic', 'amazing', 'incredible'];
const PRESSURE_PATTERNS =
  /\b(act now|limited time|last chance|hurry|don'?t miss|final reminder|expires?|discount|free|special offer|guarantee[ds]?)\b/i;
const AI_DISCLAIMER_PATTERN = /\bas an ai\b|\blanguage model\b/i;
/** Empty filler follow-ups ("just checking in") that say nothing specific. */
const CLICHE_PATTERN = /\b(just (checking in|following up|touching base|wanted to check)|touch(ing)? base|checking in|check in)\b/i;
/** Guilt-tripping or pointing at the silence. A follow-up may come back to the chat, never blame the author for not replying. */
const SILENCE_GUILT_PATTERN =
  /\b(haven'?t (heard|received|gotten)|have not (heard|received)|been a while|(haven'?t|have not) (replied|responded|answered)|no (response|reply)|(didn'?t|did not|never) (hear|get) back|heard nothing|radio silence|still waiting|ignor\w+|left me hanging)\b/i;
/**
 * A follow-up has to READ like a follow-up: it must visibly come back to the earlier conversation.
 * Without one of these cues the draft reads like a brand-new message.
 */
const FOLLOWUP_CUE_PATTERN =
  /\b(circl(e|ing) back|follow(ing)? up (on|with|about)|come back to|coming back to|came back to|pick(ing)? (this|that|it|things|our (chat|conversation)) (back )?up|pick(ing)? up where|pick(ing)? (it|this|that) back|revisit\w*|return(ing)? to|continu(e|ing) (our|the|with|where|on)|got me thinking|stayed with me|been thinking|still thinking|left off|one more (note|thought|try)|the other day|earlier this week|earlier today|earlier on|a (little|short) while ago|this (morning|afternoon)|yesterday|in case my (last|earlier|previous)|my (last|earlier|previous) (message|note)|when we (chatted|talked|spoke)|our (chat|conversation) (about|on)|you (asked|mentioned|shared|told me))\b/i;
/**
 * Promises or offers of FUTURE contact. Messenger can only deliver follow-ups for 7 days, and a
 * promise we cannot keep ("I'll reach out in a few months") is worse than no message.
 */
const FUTURE_CONTACT_PATTERN =
  /\b(in (a|a couple of|a few|few|\d+) (days?|weeks?|months?)|next (week|month)|reach(ing)? (back )?out (to you )?(later|in|again)|drop you a (quick )?(note|line|message)|remind you|get back to you|when your schedule clears|down the road|at a later (date|time)|quiet time|keep (your )?(number|details|email|contact)|i(?:'ll| will) (reach|message|text|contact|ping|check back|write))\b/i;
/** Guessing why the author went quiet or what they feel; only what they actually said may be used. */
const ASSUMED_REASON_PATTERN =
  /\b(might not be (ideal|a good time)|not be ideal right now|you (would|might|may|must) (hesitate|be busy|feel|be feeling)|i (completely |totally )?understand why you)\b/i;
/** Claims about results, launches or guarantees that Emma is not in a position to make. */
const OUTCOME_CLAIM_PATTERN =
  /\b(guarantee\w*|best possible|strong launch|bestsell\w*|best[- ]seller\w*)\b|\b(maxim\w+|boost\w*|increas\w+)\b[^.?!]{0,30}\b(visibility|exposure|sales|reach)\b/i;
/** Offering the author an exit ("should I close our chat?") invites a "yes" and undoes the follow-up. */
const END_CONVERSATION_PATTERN =
  /\b(close|end|wrap up) (the|our|this|your) (chat|conversation|door|thread|file|case|account|request)\b|\bclose (it|this) (out|off)\b/i;
/**
 * Hinting that the author missed our message is only true if Meta told us it was not opened.
 * For opened (or unknown) messages it would be inaccurate and slightly insulting.
 */
const MISSED_MESSAGE_PATTERN =
  /\b(got|get|was|were|is) buried|slipped (by|through|past)|got lost|(might|may|could) have (missed|overlooked)|in case (you|it|that) (missed|overlooked|slipped)|in case my (last|earlier|previous) (note|message)/i;
/**
 * Referring to the author's own question about guarantees ("your question about sales guarantees")
 * is fine; only CLAIMING a guarantee is not. These mentions are removed before the claim checks run.
 */
const GUARANTEE_TOPIC_PATTERN = /\b(question|questions|asked|asking|wondering|wondered|concern|concerns)\b[^.?!]{0,40}\bguarantee\w*/gi;
/** Named plans/products: the first follow-up should re-open the conversation, not pitch a package. */
const PLAN_NAME_PATTERN =
  /\b(kickstarter|nationwide)\b|\bglobal (publishing )?(plan|package|kit)\b|\b(silver|gold|bronze|platinum) (marketing )?(bundle|package|plan)\b/i;

export type FollowUpValidation = { ok: true } | { ok: false; reason: string };

/** Strip wrapper noise the model sometimes adds (quotes, "Emma:" labels, code fences). */
export function normalizeMessage(raw?: string | null): string {
  let text = (raw || '').trim();
  text = text.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
  const stripQuotes = (s: string) => s.replace(/^["“”']+|["“”']+$/g, '').trim();
  text = stripQuotes(text);
  text = text.replace(/^(emma|assistant)\s*:\s*/i, '');
  text = stripQuotes(text);
  return text.replace(/\s+/g, ' ');
}

function wordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

/** Jaccard similarity of word sets, 0..1. */
export function similarity(a: string, b: string): number {
  const A = wordSet(a);
  const B = wordSet(b);
  if (A.size === 0 || B.size === 0) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
}

export interface ValidationContext {
  /** Whether the author has opened our last message; lets the validator reject wording that contradicts it. */
  seenStatus?: 'seen' | 'unseen' | 'unknown' | null;
}

export function validateFollowUpText(
  text: string,
  previousAgentMessages: string[] = [],
  context: ValidationContext = {}
): FollowUpValidation {
  if (text.length < FOLLOWUP_MIN_CHARS) return { ok: false, reason: 'too_short' };
  if (text.length > FOLLOWUP_MAX_CHARS) return { ok: false, reason: 'too_long' };
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co)\b/i.test(text)) {
    return { ok: false, reason: 'contains_link' };
  }
  if (/\d[\d\s().-]{6,}\d/.test(text)) return { ok: false, reason: 'contains_phone_number' };
  // Naming the TOPIC ("your question about pricing") is fine when the author asked; quoting amounts is not.
  if (/[$€£]|%|\bpercent\b|\b\d[\d,.]*\s?(dollars?|usd|bucks)\b/i.test(text)) {
    return { ok: false, reason: 'mentions_pricing' };
  }
  const withoutGuaranteeTopic = text.replace(GUARANTEE_TOPIC_PATTERN, ' ');
  if (PRESSURE_PATTERNS.test(withoutGuaranteeTopic)) return { ok: false, reason: 'pressure_language' };
  if (/[*_#`]/.test(text)) return { ok: false, reason: 'markdown_characters' };
  if (/\p{Extended_Pictographic}/u.test(text)) return { ok: false, reason: 'contains_emoji' };
  if (AI_DISCLAIMER_PATTERN.test(text)) return { ok: false, reason: 'ai_disclaimer' };
  if (CLICHE_PATTERN.test(text)) return { ok: false, reason: 'empty_followup_cliche' };
  if (SILENCE_GUILT_PATTERN.test(text)) return { ok: false, reason: 'refers_to_their_silence' };
  if (PLAN_NAME_PATTERN.test(text)) return { ok: false, reason: 'names_a_plan_or_package' };
  if (FUTURE_CONTACT_PATTERN.test(text)) return { ok: false, reason: 'promises_future_contact' };
  if (ASSUMED_REASON_PATTERN.test(text)) return { ok: false, reason: 'assumes_a_reason_for_silence' };
  if (OUTCOME_CLAIM_PATTERN.test(withoutGuaranteeTopic)) return { ok: false, reason: 'makes_outcome_claim' };
  if (END_CONVERSATION_PATTERN.test(text)) return { ok: false, reason: 'offers_to_end_conversation' };
  if (context.seenStatus && context.seenStatus !== 'unseen' && MISSED_MESSAGE_PATTERN.test(text)) {
    return { ok: false, reason: 'implies_message_was_missed' };
  }

  const lower = text.toLowerCase();
  if (BANNED_WORDS.some((w) => lower.includes(w))) return { ok: false, reason: 'banned_word' };

  const questionMarks = (text.match(/\?/g) || []).length;
  if (questionMarks !== 1 || !text.endsWith('?')) {
    return { ok: false, reason: 'must_end_with_exactly_one_question' };
  }

  if (!FOLLOWUP_CUE_PATTERN.test(text)) return { ok: false, reason: 'missing_followup_framing' };

  if (previousAgentMessages.some((prev) => similarity(text, prev) >= 0.75)) {
    return { ok: false, reason: 'near_duplicate_of_earlier_message' };
  }

  return { ok: true };
}

export interface RawGeneration {
  message?: string;
  /** 'caution' when a human should think twice before sending; never prevents a draft. */
  advice?: 'send' | 'caution';
  adviceReason?: string;
}

export type FinalizedGeneration =
  | { status: 'send'; message: string; caution?: string }
  | { status: 'invalid'; reason: string };

/**
 * Turn the model's structured output into a validated draft. The model only advises:
 * a 'caution' is carried along for the reviewer but never suppresses the draft.
 */
export function finalizeGeneration(
  raw: RawGeneration | null | undefined,
  previousAgentMessages: string[] = [],
  context: ValidationContext = {}
): FinalizedGeneration {
  if (!raw || typeof raw !== 'object') return { status: 'invalid', reason: 'empty_model_output' };
  const message = normalizeMessage(raw.message);
  const check = validateFollowUpText(message, previousAgentMessages, context);
  if (!check.ok) return { status: 'invalid', reason: check.reason };

  const caution =
    raw.advice === 'caution' ? (raw.adviceReason || 'The AI suggests reviewing this carefully.').trim().slice(0, 200) : undefined;
  return caution ? { status: 'send', message, caution } : { status: 'send', message };
}
