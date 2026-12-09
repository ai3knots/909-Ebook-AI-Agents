import { z } from 'zod';

/**
 * Facts the visitor has ALREADY given, judged by meaning by the stage evaluator (same LLM call, no extra latency).
 * They are OR'd with the keyword scanner, so they can only remove a redundant question, never add one.
 */
const answered = (what: string) =>
  z.boolean().describe(`True if the VISITOR (not the advisor) has already ${what}, in ANY wording, even vaguely or "not sure". False if not mentioned yet.`);

export const knownFactsSchema = z.object({
  progressKnown: answered('said how much of the book is written or its status (finished, half done, 0 pages, only notes/an idea, "200 pages")'),
  editingCoverKnown: answered('said whether they need editing, a cover or formatting (or that they need everything / it is all ready)'),
  goalsKnown: answered('described what they want from the book (sales, readers, inspire people, legacy, Amazon or bookstores, a gift)'),
  reachKnown: answered('said WHERE they want the book sold or published (Amazon only, multiple platforms, bookstores, named stores, worldwide / international, or that they are unsure, asked us to suggest where, or said yes to our suggestion of where; read through typos). A goal, a deadline ("by Christmas"), an audience ("children and parents") or asking about process or cost does NOT count'),
  lengthKnown: answered('answered how long the book should be (e.g. "around 100 pages", "a thick book", "longer", "not sure")'),
  wantsUsToWrite: answered('said they want us / a writer to write, finish or co-write the book'),
  storyKnown: answered('described the story, plot or subject of the book beyond just naming a genre'),
  coverKnown: answered('said whether they have a cover or need one designed'),
  launchKnown: answered('said when they want the book published or out'),
  publishedStatus: z
    .enum(['new', 'published', 'unknown'])
    .describe('Whether THIS book is already published (e.g. "on Amazon since 2024") or new/unpublished; unknown if not said.'),
  marketingPlatformKnown: answered('said where their published book is currently sold or listed'),
  marketingGoalKnown: answered('said what they want from marketing (more sales, more readers, visibility, bookstores)'),
  marketingBudgetKnown: answered('said anything about a marketing budget (an amount, "small", "not much", "flexible")'),
});

export type KnownFacts = z.infer<typeof knownFactsSchema>;

export const EMPTY_KNOWN_FACTS: KnownFacts = {
  progressKnown: false,
  editingCoverKnown: false,
  goalsKnown: false,
  reachKnown: false,
  lengthKnown: false,
  wantsUsToWrite: false,
  storyKnown: false,
  coverKnown: false,
  launchKnown: false,
  publishedStatus: 'unknown',
  marketingPlatformKnown: false,
  marketingGoalKnown: false,
  marketingBudgetKnown: false,
};

/** A fact once known stays known; a definite published status wins over "unknown". */
export function mergeKnownFacts(a?: Partial<KnownFacts> | null, b?: Partial<KnownFacts> | null): KnownFacts {
  const out: KnownFacts = { ...EMPTY_KNOWN_FACTS };
  for (const key of Object.keys(EMPTY_KNOWN_FACTS) as (keyof KnownFacts)[]) {
    if (key === 'publishedStatus') continue;
    (out as any)[key] = Boolean(a?.[key]) || Boolean(b?.[key]);
  }
  const status = b?.publishedStatus && b.publishedStatus !== 'unknown' ? b.publishedStatus : a?.publishedStatus;
  out.publishedStatus = status || 'unknown';
  return out;
}

/** Every visitor message (oldest first, trimmed) so the evaluator can judge facts said before its 8-message window. */
export function buildVisitorDigest(visitorTexts: string[], maxMessages = 20): string {
  const lines = visitorTexts
    .map((t) => t.replace(/\s+/g, ' ').trim().slice(0, 220))
    .filter(Boolean)
    .slice(-maxMessages);
  return lines.map((t, i) => `${i + 1}. ${t}`).join('\n') || '(none yet)';
}

interface ScannedAnswers {
  pagesAnswered: boolean;
  editingCoverAnswered: boolean;
  goalsAnswered: boolean;
  mktBookPlatformAnswered: boolean;
  mktGoalAnswered: boolean;
  mktBudgetAnswered: boolean;
}

/** Marks keyword-scanned answers as given when the LLM says the visitor already said them. */
export function applyKnownFactsToTurns(turns: ScannedAnswers, facts?: Partial<KnownFacts> | null): void {
  if (!facts) return;
  if (facts.progressKnown) turns.pagesAnswered = true;
  if (facts.editingCoverKnown) turns.editingCoverAnswered = true;
  if (facts.goalsKnown) turns.goalsAnswered = true;
  if (facts.marketingPlatformKnown) turns.mktBookPlatformAnswered = true;
  if (facts.marketingGoalKnown) turns.mktGoalAnswered = true;
  if (facts.marketingBudgetKnown) turns.mktBudgetAnswered = true;
}
