/**
 * Sales feedback (6 Dec, PPC): talk about the book first to build comfort, then explain the process and plans.
 * Live-chat leads used to skip the Discovery step because the topic was already known.
 */
import type { PromptBlock } from './billingReturnBlocks';

export const NODE = {
  intro: 'node_01kz8mgmczea48cgjgrernc1g9',
  discovery: 'node_01kz8mqzzfemkv6xmypm2pe82n',
  qualification: 'node_01kz9474weekqvzd49h5y4mepy',
  howWeWork: 'node_01kz92j9dhegyrpyq47dy7cvxh',
  plan: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr',
  exit: 'node_01kz8qs09ge8na1wnsfd8rh5k5',
};

/** Everything in the Discovery prompt from this heading on (caller memory) is kept as it is. */
export const DISCOVERY_MEMORY_HEADING = '# CALLER CONTEXT & MEMORY';

export const DISCOVERY_HEAD = `# BOOK CONVERSATION FIRST (MANDATORY)
Objective: make the author comfortable by talking about THEIR book before anything about us. This is a friendly chat, not a form.
- Start from something specific they already told us in chat, the form or this call ({{book_topic}}, {{full_chat_transcript}}) and say in a few words what you like about it. Then ask ONE open question that goes further: what inspired it, who they hope will read it, what it means to them, or where it stands now.
- One question per turn, 1-2 short sentences. React to what they actually answered before asking anything else.
- Never ask again for something they already told us, and never read their details back as a list.
- HARD RULE FOR THIS STEP, OVERRIDES the negotiation, discount, courtesy rate, deposit, installment and anti-hang-up rules in your general instructions: do NOT mention services, the process, plans, prices, discounts, "flexible options", deposits or installments, and do not ask for an email or phone number.
- If they say they cannot afford it or are thinking of giving up, acknowledge it in one sentence, tell them there is no pressure and nothing to decide today, then ask about the book.
- Judge when they have opened up: usually after a couple of exchanges, sooner if their answers are short. Never interrogate. Then ask in one sentence whether they would like to hear how we can help.
- If they ask about price, plans or the process, or are short of time, do not hold them here: answer with one short sentence and move on.
- If they called about something else (for example ordering copies of a published book) or are worried or discouraged, deal with that first, warmly and without pushing. Do not pitch.`;

export const SMALL_PARTS_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PROCESS_IN_SMALL_PARTS -->',
  end: '<!-- END:PROCESS_IN_SMALL_PARTS -->',
  body: `# EXPLAIN IN SMALL PARTS (MANDATORY, OVERRIDES how the 6-step process is delivered below)
- NEVER recite all six steps in one turn and never count them out as a list. Each turn covers at most two stages in 1-2 short sentences, tied to their own book, then ask how that sounds and wait for the answer.
- If they already have finished text, artwork or a layout they like, say first that it stays their work: nothing is changed without their approval.
- Skip what does not apply to them. If they say they understand, or ask about price or plans, stop explaining and ask whether they are ready to look at the options.`,
};

/** A worry about money must not be read as a price question, or the author is pitched at once. */
const NOT_A_PRICE_ASK = 'Saying they are worried about money, cannot afford it, or are thinking of giving up is NOT asking for a price';

/** New wording for existing routes, keyed by edge id. */
export const EDGE_CONDITIONS: Record<string, string> = {
  // Intro -> Discovery
  edge_01kz8mqzzgeg296azq3mfgzhnw:
    'If the user is available to talk now AND this is a publishing call (not marketing, ghostwriting or audiobook) AND the agent has not yet had a conversation with them about their book on a PHONE call (a live chat or website form does not count, even when the book topic is already known) AND they have not directly asked for prices, plans or a contract. This includes callers who are worried about cost or thinking of giving up',
  // Intro -> Qualification
  edge_01m0mms8pae44r3gerdgz45qkb:
    'If the user is ready to talk AND the book was already discussed with them on a previous PHONE call (last_completed_stage is discovery or qualification, or recent_calls_context shows that conversation). Never because of a live chat or website form alone',
  // Intro -> Plan presentation
  edge_01m0mmsq3tezcaz29qkpgny4tb: `If the user is ready to talk AND (already completed qualification or value building on a previous PHONE call, OR last_completed_stage is value_building, plan_presentation, or contract, OR the user directly asks what it costs or asks about publishing packages, plans, a proposal or a contract). ${NOT_A_PRICE_ASK}`,
  // Discovery -> Qualification
  edge_01kz948yfne9t97ajhsav24s2w:
    'The author has talked about their book in their own words, the agent has responded to it, and the author either agreed to hear how we can help or has moved on from talking about the book. Never right after the first question',
  // How we work -> Plan presentation
  edge_01kz947xvjej7rpthra5t0rr0x:
    'Once the caller has heard how the publishing process works, in as much detail as they wanted, AND expresses satisfaction or readiness to explore options, OR asks about publishing plans or pricing, OR mentions or provides their email address to receive the publishing roadmap.',
};

export const NEW_EDGES = [
  {
    id: 'edge_discovery_to_plan_direct_ask',
    source: NODE.discovery,
    target: NODE.plan,
    condition: `ONLY when the author's own latest words ask what it costs, or ask for packages, plans, a proposal or a contract. Never because the agent mentioned options. ${NOT_A_PRICE_ASK}.`,
  },
  {
    id: 'edge_discovery_to_exit',
    source: NODE.discovery,
    target: NODE.exit,
    condition: 'The author says they cannot talk now, asks to be called another time, or clearly asks to end the call.',
  },
];
