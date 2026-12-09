/**
 * Alex must never tell an author their manuscript is edited, formatted or ready when they never said so: they
 * would think they need no editing. Questions ("Is it already edited?") are left alone.
 */
const CLAIMS_READY =
  /\b(?:already|fully|professionally)\s+(?:been\s+)?(?:edited|formatt?ed|proofread|polished)\b|\bready to (?:go|publish|print)\b|\b(?:edited|formatt?ed) and ready\b|\bno (?:need for|editing needed)\b/i;
const SAID_READY =
  /\b(?:edited|formatt?ed|proofread|polished|typeset)\b|\bready\b|\b(?:don'?t|dont|do not|no) need\w*\s+(?:any\s+)?(?:editing|formatt?ing)\b/i;

/** A question built on the claim ("Since it is ready to go, when...?") keeps only its real question. */
const CLAIM_PREMISE = /^(?:since|as|now that|because|given that)\b[^?]*?,\s*(?=\w)/i;

function cleanSentence(sentence: string): string | null {
  if (!CLAIMS_READY.test(sentence)) return sentence;
  if (!sentence.trim().endsWith('?')) return null;
  const premise = sentence.trim().match(CLAIM_PREMISE);
  if (!premise || !CLAIMS_READY.test(premise[0])) return sentence;
  const rest = sentence.trim().slice(premise[0].length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

export function dropUnsaidReadiness(reply: string, visitorText: string): string {
  if (SAID_READY.test(visitorText) || !CLAIMS_READY.test(reply)) return reply;
  const kept = reply
    .split(/\n\s*\n+/)
    .map((bubble) =>
      bubble
        .split(/(?<=[.!?])\s+/)
        .map(cleanSentence)
        .filter((s): s is string => Boolean(s))
        .join(' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n\n');
  return kept || reply;
}
