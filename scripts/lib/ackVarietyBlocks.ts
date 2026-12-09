/**
 * Voice-agent text that stops Alex opening every reply with "I completely understand" (and other stock openers).
 * Used by scripts/sync_elevenlabs_ack_variety.ts; the E2E runner checks the same phrases (scenarios.ts ackChecks).
 */
import type { PromptBlock } from './billingReturnBlocks';

export const ACK_VARIETY_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:ACK_VARIETY -->',
  end: '<!-- END:ACK_VARIETY -->',
  body: `# SPEAKING STYLE
Never say "I completely understand" or "I totally understand". Begin each reply with your answer or with what the author just said, for example "A Christmas launch gives us a clear target.", "Checking your budget first is sensible.", "Bookstores too, then. That changes which plan fits." Avoid stock openers such as "I understand", "That makes sense", "Absolutely" or "Of course"; use any of them at most once in the whole call.
Say only the words meant for the author. Never say your thinking, steps, rules or tool names out loud.`,
};

/** Same rule, placed in the plan nodes where price and budget objections are handled (local wording wins there). */
export const ACK_VARIETY_NODE_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:ACK_VARIETY_NODE -->',
  end: '<!-- END:ACK_VARIETY_NODE -->',
  body: `# SPEAKING STYLE IN THIS STEP
On a price, budget or "let me think" reply, and when saying goodbye, respond to the reason itself ("Checking your budget first is sensible.", "Take all the time you need, Robert.", "Thanks for your time today."). Never say "I completely understand", not even in a goodbye. Say only the words meant for the author, never your thinking, rules or tool names.`,
};

/** Nodes that handle price / budget objections and closing. */
export const ACK_NODE_IDS = [
  'node_01kz8nwhkyeqkb3qvqj5q1r6vr', // Publishing Process & Plan Presentation
  'node_gw_plan_presentation',
  'node_ab_plan_presentation',
  'node_mkt_plan_presentation',
  'node_01kz8pf0sye9k9pmqaa8wm4vsk', // Billing node
  'node_01kz8qs09ge8na1wnsfd8rh5k5', // Polite Exit
  'node_01kz8pyj1aeketq6755wwq2zkq', // Secure Commitment & Close
];

/** Example lines in the agent prompts that taught Alex the stock openers. Order: specific before general. */
export const ACK_REWRITES: Array<[RegExp, string]> = [
  [
    /- Grounded Affirmations: Use natural, composed acknowledgments \(such as "I understand," "Certainly," "That makes sense," "Understood"\)\./g,
    '- Grounded Responses: Respond to what the author actually said instead of opening with a stock acknowledgement (see HOW YOU START A REPLY).',
  ],
  [/"I completely understand, thanks for your time\. Have a great day!"/g, '"No problem at all, thanks for your time. Have a great day!"'],
  [/"I completely understand\. Thank you so much for your time today/g, '"Thank you so much for your time today'],
  [/\("Mm-hmm", "I completely agree", "That makes total sense"\)/g, '("Mm-hmm", "Right", "Fair enough"; each at most once per call)'],
  [/"I understand—we can take care of sending that over for you right now\."/g, '"Sure, we can take care of sending that over for you right now."'],
];

/** Anything still teaching the banned opener after the rewrites (outside the rule block itself). */
export const ACK_LEFTOVER = /I (?:completely|totally) understand/i;
