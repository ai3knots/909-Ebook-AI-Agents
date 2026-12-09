import { PLATFORM_REACH_QUESTION } from '@/lib/publishingPlans';

/**
 * Knowledge-base question sentences are swapped for their topic just before the prompt reaches the model,
 * so there is no ready-made sentence to copy and Alex has to ask in his own words.
 */
const STOCK_TOPICS: Array<[RegExp | string, string]> = [
  [/May I (?:know|have) your name so I know who I(?:'m| am) (?:chatting|speaking) with\?/g, 'their name'],
  ["What is your book about, or what genre are you working on?", 'what the book is about / its genre'],
  ['What topic or genre is your book in?', 'the topic or genre'],
  ["Are you working on fiction, nonfiction, a children's book, or something else?", "the kind of book (fiction, nonfiction, children's, other)"],
  [/Roughly how many pages (?:is your manuscript so far|or words do you have written so far|is your manuscript)\?/g, 'how many pages they have so far (only that)'],
  ['Is your manuscript already edited and formatted, or will you need help with that?', 'whether the manuscript is already edited and formatted'],
  ['What is the story about?', 'what their story is about'],
  ['Do you already have a book cover, or should our team design one?', 'whether they already have a book cover'],
  ['When are you hoping to have the book out?', 'when they hope to publish'],
  [/Is your manuscript already edited, or will you need professional editing, custom cover design, and formatting\?/g, 'whether it is already edited or needs editing, cover design and formatting'],
  [PLATFORM_REACH_QUESTION, 'whether they want the book on Amazon only or on multiple platforms'],
  ['Does this plan cover everything you have in mind for your book?', 'whether the plan covers what they have in mind'],
];

export function toTopics(prompt: string): string {
  return STOCK_TOPICS.reduce(
    (text, [stock, topic]) => text.replaceAll(stock as string, `[your own question about ${topic}]`),
    prompt
  );
}
