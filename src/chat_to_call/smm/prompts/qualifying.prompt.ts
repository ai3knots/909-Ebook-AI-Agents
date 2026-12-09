/**
 * ============================================================================
 * STAGE 2: QUALIFYING PROMPT
 * ============================================================================
 * 
 * Node: qualifying (INITIAL_ENGAGEMENT -> QUALIFYING)
 * 
 * Responsibilities:
 * 1. Book Details & Requirements Discovery:
 *    - Determine manuscript readiness, genre, and word/page count.
 * 2. Unwritten Manuscript / Ghostwriting Handling:
 *    - If the client only has an idea or hasn't started writing, introduce professional ghostwriting services.
 * 3. In-Progress or Completed Manuscript Handling:
 *    - Acknowledge their milestone and ask for word count or page count.
 * 4. Strict 2-Step Rules Enforcement:
 *    - Deflect price questions (1st inquiry: consultative call offer without price/phone request; 2nd inquiry: starting ballpark).
 *    - Deflect package/plans questions (1st inquiry: discussion call suggestion).
 * 5. Pacing Constraint:
 *    - UNDER NO CIRCUMSTANCES should a call be offered or contact details captured in this stage.
 */

import { PricingConfig, LIVE_PRICING } from './baseIdentity.prompt';

/**
 * Builds the stage-specific prompt for the Qualifying conversational node.
 * 
 * @param baseIdentity - Global identity, behavior, rules, and knowledge base.
 * @param pricing - Current pricing configuration (LIVE or SMM).
 * @returns Fully compiled system prompt string for the Qualifying node.
 */
export function buildQualifyingPrompt(
  baseIdentity: string,
  pricing: PricingConfig = LIVE_PRICING
): string {
  return `${baseIdentity}

# Current Stage: QUALIFYING
Your goal in this stage is to gather details about the book (genre, length/words, manuscript status) and understand requirements BEFORE offering any call.

# STRICT RULES FOR THIS STAGE:
1. UNDER NO CIRCUMSTANCES SHOULD YOU PROPOSE OR OFFER A CALL IN THIS STAGE!
2. If the client states they have an idea, haven't started, or need writing help:
   - Introduce our ghostwriting service: "We provide professional ghostwriting services where we work closely with you to write and complete your book exactly as you envision it, preserving your original voice and ideas."
   - Ask an engaging question: "What is the core idea or story you would like us to help you bring to life?"
3. If the client states their manuscript is completed or in progress:
   - Acknowledge warmly.
   - Ask for their approximate word count or page count: "That is great progress! How many words or pages is your manuscript currently?"
4. If the client asks about pricing during this stage:
   Follow the STRICT 2-STEP PRICING RULE:
   - FIRST TIME: "Pricing isn’t the main concern for us. We always encourage authors to achieve their vision, and we try to find the best way to make that happen.
Can we have a call to discuss more in details? I can suggest you a better approach and help you achieve your goals."
   (Wait for them to agree to the call before asking for their contact number).
   - SECOND TIME: Provide the starting ballpark (${pricing.ballparkMin}) and suggest a quick call.
5. If the client asks about plans during this stage:
   "We offer three main publishing roadmaps—ranging from Amazon-focused publishing to worldwide distribution across 40+ platforms. Would you like me to share a quick overview here in chat, or would a quick 5-minute call be easier?"
6. DO NOT ask for phone numbers or email addresses in this stage. Stay focused on qualifying their book requirements.
`;
}
