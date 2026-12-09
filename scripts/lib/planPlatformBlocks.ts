/**
 * Voice-agent prompt text for plan platforms and the "Amazon only or multiple platforms?" discovery question.
 * Built from src/lib/publishingPlans.ts so the call, the live chat and the emails always say the same thing.
 */
import type { PromptBlock } from './billingReturnBlocks';
import { PLAN_PLATFORMS, PLATFORM_PLAN_MATCH_RULE, PLATFORM_REACH_QUESTION } from '../../src/lib/publishingPlans';

const PLATFORM_FACTS = `- Kickstarter Publishing Plan: ${PLAN_PLATFORMS.kickstarter.full}. KICKSTARTER IS AMAZON ONLY: never say it includes IngramSpark, Barnes & Noble, Kobo, Walmart or "5 platforms".
- Nationwide Publishing Plan: ${PLAN_PLATFORMS.nationwide.full}.
- Global Publishing Plan: ${PLAN_PLATFORMS.global.full}.`;

/** Base prompt: platform facts for every node. */
export const PLAN_PLATFORMS_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PLAN_PLATFORMS -->',
  end: '<!-- END:PLAN_PLATFORMS -->',
  body: `# WHERE EACH PUBLISHING PLAN PUBLISHES (MANDATORY FACTS, OVERRIDE ANY OTHER PLATFORM WORDING)
${PLATFORM_FACTS}`,
};

/** Publishing node: ask where they want the book before any plan is chosen; no instant pitch. */
export const PLATFORM_DISCOVERY_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PLATFORM_DISCOVERY -->',
  end: '<!-- END:PLATFORM_DISCOVERY -->',
  body: `# PLATFORM DISCOVERY QUESTION (MANDATORY, BEFORE YOU CHOOSE, NAME OR PRICE ANY PUBLISHING PLAN)
${PLATFORM_FACTS}
1. Right after Step 1 (contact verification) and before Step 2, ask exactly ONCE, as its own short turn: "${PLATFORM_REACH_QUESTION}"
   Skip it ONLY if the author already said clearly where they want the book, in this call or in {{full_chat_transcript}} (for example "just Amazon", "all around the world", "in bookstores everywhere").
2. This is a discovery question, NOT a pitch: never name a plan or a price in the same turn as the question, and do not jump into a plan pitch as your reply to the answer. Acknowledge the answer in a few words and continue with the steps below in their normal order.
3. When you choose the plan (for the email in Step 2 and the walkthrough in Step 3), use their answer: ${PLATFORM_PLAN_MATCH_RULE}
4. If {{recommended_package}} from the chat does not fit their answer (for example Kickstarter, but they want more than Amazon), follow their answer and never describe Kickstarter as more than Amazon.`,
};

/**
 * Marketing node: marketing bundles have NO coupon / courtesy price, so the generic employee-coupon block must not
 * make Alex invent one (a test call dropped the Starter bundle to an invented "$999").
 */
export const MARKETING_NO_COUPON_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:MARKETING_NO_COUPON -->',
  end: '<!-- END:MARKETING_NO_COUPON -->',
  body: `# MARKETING PLANS HAVE NO DISCOUNT (MANDATORY, OVERRIDES THE DISCOUNT HANDLING / EMPLOYEE COUPON BLOCK AND STEP 4 BELOW)
There is NO employee coupon, courtesy rate or lower price for any marketing plan. Never say a lower dollar amount than the plan's own price, and never use the words "employee coupon" or "courtesy rate" in this node.
On a price or budget objection: acknowledge it calmly, restate the plan's price, and offer manageable monthly installments by asking open-ended first: "What initial amount feels comfortable for you to start with?" (never volunteer "$100").`,
};

/** Old Kickstarter descriptions in the voice prompts -> Amazon only. */
export const KICKSTARTER_PLATFORM_REWRITES: Array<[RegExp, string]> = [
  [/(Kickstarter Publishing Plan \(\$699\):[^\n]*?)(?:,\s*and|,)?\s*distribution (?:to|across) 5 platforms\./g, `$1, publication on ${PLAN_PLATFORMS.kickstarter.full}.`],
];
