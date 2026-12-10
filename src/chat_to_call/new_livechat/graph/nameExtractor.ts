export const NAME_STOP_WORDS = new Set([
  // "call me right now / back / tomorrow" is not a name.
  'right', 'now', 'back', 'tomorrow', 'today', 'tonight', 'later', 'asap', 'immediately', 'soon', 'then', 'please',
  'not',
  'working',
  'writing',
  'looking',
  'ready',
  'finished',
  'busy',
  'available',
  'interested',
  'publishing',
  'published',
  'author',
  'authors',
  'first',
  'first-time',
  'time',
  'already',
  'yes',
  'no',
  'yep',
  'yeah',
  'ok',
  'hi',
  'hello',
  'hey',
  'book',
  'books',
  'pages',
  'page',
  'words',
  'novel',
  'fiction',
  'manuscript',
  'draft',
  'edited',
  'formatted',
  'thanks',
  'thank',
  'you',
  'programmer',
  'developer',
  'here',
  'good',
  'fine',
  'okay',
  'sure',
  'comfortable',
  'comfertale',
  'asking',
  'trying',
  'going',
  'doing',
  'new',
  'about',
  'from',
  'just',
  'still',
  'very',
]);

/** Every way Alex asks for a name ("your full name", "who I am chatting with", "what name you prefer to go by"). */
export const AI_ASKED_NAME_REGEX =
  /\b(your (?:full |first |good |preferred )?name|may i (?:know|have) your name|who i(?:'?m| am) (?:chatting|speaking|talking) with|what (?:should i call you|name (?:do )?you (?:prefer|like|go by)|do you (?:prefer to )?go by)|prefer to go by|how (?:should|can|may) i (?:best )?address you)\b/i;

const HONORIFIC_REGEX = /^(?:mr|mrs|ms|miss|dr|prof)\.?$/i;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const CONTACT_REGEX =
  /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const DECLINED_REGEX =
  /\b(no\b|not now|not yet|later|more info|more information|can'?t|cannot|won'?t|don'?t|not comfortable|privacy)\b/i;
const EXPLICIT_NAME_PATTERNS = [
  /\b(?:my\s+name\s+is|call\s+me|name\s*:\s*)\s*([a-zA-Z][a-zA-Z'-]{1,20}(?:\s+[a-zA-Z][a-zA-Z'-]{1,20})?)(?=\s*(?:[,.;!?\n]|and\b|but\b|i\b|my\b|$))/i,
  /\bthis\s+is\s+([A-Z][a-zA-Z'-]{1,20})(?=\s*(?:[,.;!?\n]|and\b|but\b|i\b|here\b|$))/,
];

function formatNameParts(parts: string[]): string {
  return parts.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Formats an author's name for friendly conversational use (first name only, preserving honorifics like "Mr. X").
 */
export function formatFriendlyFirstName(fullName: string | null | undefined): string | null {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  if (HONORIFIC_REGEX.test(parts[0]) && parts.length >= 2) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

/**
 * Parses a bare or lightly prefixed name reply (e.g. "Mr. X", "I'm Maya") after the advisor asks for a name.
 */
export function parseContextualAuthorName(userText: string): string | null {
  const stripped = userText
    .replace(/^(?:hi|hello|hey|yes|yeah|yep|sure)[,!.\s]+/i, '')
    .replace(/^(?:i'?m|i am|it'?s|its|this is|this|my name is|call me|name\s*:\s*)\s+/i, '')
    .replace(/[.!?,]+$/g, '')
    .trim();

  // A reply with digits ("about 200 pages") is book detail, not a name.
  if (/\d/.test(stripped)) return null;

  const candidateParts = stripped.split(/\s+/).filter((w) => {
    const clean = w.replace(/\.$/, '');
    if (!clean || NAME_STOP_WORDS.has(clean.toLowerCase())) return false;
    return HONORIFIC_REGEX.test(w) || /^[a-zA-Z][a-zA-Z'.-]{0,20}$/.test(w);
  });

  const hasSubstantiveToken = candidateParts.some((w) => !HONORIFIC_REGEX.test(w));
  if (!hasSubstantiveToken || candidateParts.length === 0 || candidateParts.length > 3) {
    return null;
  }
  return formatNameParts(candidateParts);
}

/**
 * Extracts an author's name ONLY when explicitly introduced in chat text (never from email addresses).
 */
export function extractExplicitAuthorName(humanTexts: string[]): string | null {
  for (const raw of humanTexts) {
    const cleaned = raw.replace(EMAIL_REGEX, ' ');
    for (const regex of EXPLICIT_NAME_PATTERNS) {
      const match = cleaned.match(regex);
      if (!match?.[1]) continue;
      const parts = match[1]
        .trim()
        .split(/\s+/)
        .filter((w) => !NAME_STOP_WORDS.has(w.toLowerCase()));
      if (parts.length > 0 && parts.length <= 3) {
        return formatNameParts(parts);
      }
    }
  }
  return null;
}

function findPrecedingAgentText(
  turns: Array<{ role: string; content: string }>,
  userIndex: number
): string | null {
  for (let j = userIndex - 1; j >= 0; j--) {
    if (turns[j].role === 'user') return null;
    if (turns[j].role === 'agent') return turns[j].content || '';
  }
  return null;
}

function extractAiConfirmedName(turns: Array<{ role: string; content: string }>): string | null {
  for (const turn of turns) {
    if (turn?.role !== 'agent' || !turn.content) continue;
    const match = turn.content.match(
      /\b(?:nice\s+to\s+meet\s+you|pleasure\s+to\s+meet\s+you|great\s+to\s+meet\s+you),\s+([A-Z][a-zA-Z'-]{1,20}(?:\s+[A-Z][a-zA-Z'-]{1,20}){0,2})(?=[!.,\s])/
    );
    if (!match?.[1]) continue;
    const parts = match[1]
      .trim()
      .split(/\s+/)
      .filter((w) => !NAME_STOP_WORDS.has(w.toLowerCase()));
    if (parts.length > 0 && parts.length <= 3) {
      return parts.join(' ');
    }
  }
  return null;
}

/**
 * Extracts a visitor's name from raw { role, content } turns (explicit intros, contextual replies, or AI greeting).
 */
export function extractAuthorNameFromTurns(
  turns: Array<{ role: string; content: string }>
): string | null {
  const humanTexts: string[] = [];
  let contextualName: string | null = null;

  for (let i = 0; i < turns.length; i++) {
    const turn = turns[i];
    if (!turn?.content || turn.role !== 'user') continue;
    humanTexts.push(turn.content);

    if (contextualName) continue;
    const prevAgent = findPrecedingAgentText(turns, i);
    if (!prevAgent || !AI_ASKED_NAME_REGEX.test(prevAgent)) continue;
    if (CONTACT_REGEX.test(turn.content) || DECLINED_REGEX.test(turn.content)) continue;

    contextualName = parseContextualAuthorName(turn.content);
  }

  return extractExplicitAuthorName(humanTexts) || contextualName || extractAiConfirmedName(turns);
}

/** Returns true when the visitor sent a pure greeting, affirmation, or generic publish opener. */
export function isPureGreetingOrAffirmation(txt: string): boolean {
  const clean = txt.trim().toLowerCase().replace(/[!.,?]+/g, '').trim();
  return /^(yes|yeah|yep|yup|sure|ok|okay|hi|hello|hey|good morning|good afternoon|good evening|i want to publish my book|i wanna publish|want to publish|publish my book)$/.test(
    clean
  );
}

/** Returns true when the message asks about package pricing/rates without supplying book details. */
export function isPurePricingOrDiscountQuery(txt: string): boolean {
  const clean = txt.trim();
  const asksBookEarningsOnly =
    /\b(how much (?:it |my book |i )?(?:earns?|makes?|will make|will earn|can make|sells?)|check how much)\b/i.test(
      clean
    ) && !/\b(publish|cost|fee|charge|package|plan|service)\b/i.test(clean);

  if (asksBookEarningsOnly) return false;

  const hasPriceWord =
    /\b(price|prices|pricing|cost|costs|packages?|plans?|discount|afford|budget|rates?|charge|fees?|quote)\b/i.test(
      clean
    ) ||
    /\bhow much (?:does it cost|do you charge|is it|is this plan|are your packages|for the package|to publish)\b/i.test(
      clean
    );

  const hasBookDetail =
    /\b(\d+[\s-]*(?:pages?|words?|pgs?)|memoir|biography|autobiography|novel|fiction|non-?fiction|history|astronomy|science|children|kids|picture book|storybook|coloring book|poetry|poems|romance|fantasy|sci-?fi|thriller|mystery|self-?help|cookbook|recipe|business|christian|spiritual|horror|edited|editing|cover|formatting|finished)\b/i.test(
      clean
    );
  return hasPriceWord && !hasBookDetail;
}
