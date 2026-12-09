import type { KnownFacts } from './knownFacts';

/**
 * Sales wants a real conversation before the plan: beyond genre, pages, editing and platform,
 * Alex asks about the story, the cover and the launch timing. Each is asked at most once.
 */
export type DepthKey = 'story' | 'cover' | 'launch';

export const DEPTH_QUESTIONS: Record<DepthKey, string> = {
  story: 'What is the story about?',
  cover: 'Do you already have a book cover, or should our team design one?',
  launch: 'When are you hoping to have the book out?',
};

const ASKED: Record<DepthKey, RegExp> = {
  story: /\b(plot|storyline|story)\b[^?]{0,80}\?|what happens in/i,
  cover: /\bcover\b[^?]{0,80}\?/i,
  launch: /\bwhen\b[^?]{0,80}\b(publish|out|launch|release)|timeline in mind|target date/i,
};

const VOLUNTEERED: Partial<Record<DepthKey, RegExp>> = { cover: /\bcover\b/i };

export function pendingDepthTopics(aiTexts: string[], humanTexts: string[], facts?: Partial<KnownFacts> | null): DepthKey[] {
  const known: Record<DepthKey, boolean> = {
    story: Boolean(facts?.storyKnown),
    cover: Boolean(facts?.coverKnown),
    launch: Boolean(facts?.launchKnown),
  };
  return (Object.keys(DEPTH_QUESTIONS) as DepthKey[]).filter(
    (key) => !known[key] && !aiTexts.some((t) => ASKED[key].test(t)) && !humanTexts.some((t) => VOLUNTEERED[key]?.test(t))
  );
}

const FEATURE_REGEXES = [/\bisbn\b/i, /project manager/i, /unlimited revisions/i, /\bcover\b/i, /formatting|typesetting/i, /platforms?/i];

/** Has one message already walked them through the plan's feature list? */
export function planAlreadyExplained(aiTexts: string[]): boolean {
  return aiTexts.some((t) => /\bplan\b/i.test(t) && FEATURE_REGEXES.filter((r) => r.test(t)).length >= 3);
}

/** An ignored question is never repeated word for word; the second time round we say why it matters. */
function howToAsk(question: string, timesAsked: number): string {
  if (timesAsked === 0) return `ask ONLY this, in your own words: "${question}"`;
  if (timesAsked === 1) return `come back to this still-open point with clearly different wording and one short reason it matters (it decides which plan fits): "${question}"`;
  return 'do not repeat the Amazon-or-multiple-platforms question as before: explain in one plain sentence what each choice means for their book and invite them to say which sounds closer';
}

export function buildDepthDirective(question: string, timesAsked = 0): string[] {
  return [
    `- DISCOVERY CONVERSATION DIRECTIVE: Answer or react to what they just said, then ${howToAsk(question, timesAsked)}. Do not recommend a plan, quote anything or ask for contact details yet.`,
  ];
}

/** Easy book questions used to keep a chat alive after a "no"; code picks one so nothing is asked twice. */
const FOLLOW_UPS: Array<[RegExp, string]> = [
  [/\b(plot|storyline|story|hook|inspired|premise)\b[^?]{0,80}\?/i, 'what the story is about or what inspired it'],
  [/\b(title)\b[^?]{0,80}\?/i, 'whether they have a working title'],
  [/\b(readers?|reading|audience|pick up a copy)\b[^?]{0,80}\?/i, 'who they hope will read it'],
  [/\bcover\b[^?]{0,80}\?/i, 'what kind of cover they picture'],
  [/\bwhen\b[^?]{0,80}\b(publish|out|launch|release)|timeline in mind|season or month/i, 'when they hope to have it out'],
];

/** Marketing chats are about reach and timing, not the story or a working title. */
const MARKETING_FOLLOW_UPS = ['who they hope will read it', 'when they hope to have it out'];

export function nextFollowUpTopic(aiTexts: string[], marketing = false): string | null {
  const topics = marketing ? FOLLOW_UPS.filter(([, topic]) => MARKETING_FOLLOW_UPS.includes(topic)) : FOLLOW_UPS;
  return topics.find(([asked]) => !aiTexts.some((t) => asked.test(t)))?.[1] ?? null;
}
