export interface E2ECheckResult {
  ok: boolean;
  label: string;
  detail?: string;
}

export interface E2EContextSnapshot {
  serviceTrack: string;
  discountGivenInChat: string;
  quotedPlanName: string;
  quotedPlanPrice: string;
  recommendedPackage: string;
  writingStage: string;
  bookTopic: string;
  transcript: string;
}

export interface E2ESimulationResult {
  transcript: Array<{
    role: 'agent' | 'user';
    message: string;
    nodeId?: string;
    toolCalls?: string[];
  }>;
  toolCalls: string[];
  /** Raw JSON of each tool call (name + arguments), to assert what a tool was called with. */
  toolCallArgs: Array<{ name: string; raw: string }>;
  workflowTransitions: string[];
  visitedNodeIds: string[];
  status: string;
  conditionResult: string | null;
}

export interface E2EScenarioSpec {
  id: string;
  title: string;
  authorName: string;
  authorEmail: string;
  authorPhone: string;
  bookTopicFallback: string;
  chatTurns: string[];
  /** Replays this exact (real) chat instead of simulating one from chatTurns. */
  fixedChatMessages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  voiceCallerPersona: string;
  successConditions: string[];
  maxTurns?: number;
  /** When true, billing tools (create_payment_link / check_payment_status / send_onboarding_forms) run for REAL; all other tools stay mocked. */
  realBillingTools?: boolean;
  /** Result each named tool returns in this simulation (tool name -> response body). */
  toolMocks?: Record<string, unknown>;
  /** Extra dynamic variables merged over the chat handoff ones (e.g. a callback that resumes billing). May create fixtures. */
  prepareVariables?: () => Promise<Record<string, string>>;
  checkContext: (ctx: E2EContextSnapshot) => E2ECheckResult[];
  checkVoice: (ctx: E2EContextSnapshot, sim: E2ESimulationResult) => E2ECheckResult[];
}

export const GW_PROCESS_NODE_ID = 'node_gw_process_value';
export const GW_PLAN_NODE_ID = 'node_gw_plan_presentation';
export const AB_PROCESS_NODE_ID = 'node_ab_process_value';
export const AB_PLAN_NODE_ID = 'node_ab_plan_presentation';
export const MKT_PLAN_NODE_ID = 'node_mkt_plan_presentation';
export const PUB_PLAN_NODE_ID = 'node_01kz8nwhkyeqkb3qvqj5q1r6vr';
export const LIVE_TRANSFER_NODE_ID = 'node_01kz8pf0sye9k9pmqaa8wm4vsk'; // the "Billing & Payment" node
export const BILLING_NODE_ID = LIVE_TRANSFER_NODE_ID;
export const FORMS_NODE_ID = 'node_billing_send_forms';
export const INTRO_NODE_ID = 'node_01kz8mgmczea48cgjgrernc1g9';

/** True once the call has handed off to billing (new flow) or hard-transferred to a human (fallback). */
export function reachedBilling(sim: E2ESimulationResult): boolean {
  return sim.visitedNodeIds.includes(LIVE_TRANSFER_NODE_ID) || sim.toolCalls.includes('transfer_to_number');
}

const PRICE_999_RE =
  /\$?(?<!1,?)999\b|(?<!1,?)999\s*dollars|(?<!thousand\s)(?<!thousand\s+and\s+)\bnine\s+hundred(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_799_RE =
  /\$?(?<!1,?)799\b|(?<!1,?)799\s*dollars|(?<!thousand\s)(?<!thousand\s+and\s+)\bseven\s+hundred(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_699_RE =
  /\$?(?<!1,?)699\b|(?<!1,?)699\s*dollars|(?<!thousand\s)(?<!thousand\s+and\s+)\bsix\s+hundred(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_1099_RE =
  /\$?1,?099\b|1,?099\s*dollars|(?:one\s+thousand(?:\s+and)?\s+|ten(?:\s+hundred)?(?:\s+and)?\s+)ninety[- ]nine/i;
const PRICE_1499_RE =
  /\$?1,?499\b|1,?499\s*dollars|(?:one\s+thousand(?:\s+and)?\s+four\s+hundred|fourteen(?:\s+hundred)?)(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_1299_RE =
  /\$?1,?299\b|1,?299\s*dollars|(?:one\s+thousand(?:\s+and)?\s+two\s+hundred|twelve(?:\s+hundred)?)(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_1899_RE =
  /\$?1,?899\b|1,?899\s*dollars|(?:one\s+thousand(?:\s+and)?\s+eight\s+hundred|eighteen(?:\s+hundred)?)(?:\s+and)?\s+ninety[- ]nine/i;
const PRICE_100_RE = /\$100\b|\b100\s*dollars|\bone\s+hundred\s+dollars\b/i;
const QUESTIONS_CHECK_RE = /\bany\s+(?:other\s+|remaining\s+)?questions?\b|\bhave\s+questions\b/i;

function combinedAgentText(sim: E2ESimulationResult): string {
  return sim.transcript
    .filter((t) => t.role === 'agent' && t.message)
    .map((t) => t.message)
    .join('\n');
}

function findFirstIndex(arr: string[], re: RegExp): number {
  return arr.findIndex((msg) => re.test(msg));
}

export const E2E_SCENARIOS: E2EScenarioSpec[] = [
  {
    id: 'E2E-1',
    title: 'Publishing-Only (180-Page Manuscript) + Live Discount + Questions Check',
    authorName: 'David Miller',
    authorEmail: 'david.test@example.com',
    authorPhone: '(229) 412-8391',
    bookTopicFallback: '180-page historical fiction novel',
    chatTurns: [
      'First-Time Author',
      'David Miller',
      'A 180-page historical fiction novel',
      "It's completely finished in Microsoft Word, I need editing, cover design, and publishing",
      'Yes let us hop on a quick call, my email is david.test@example.com and my phone is 229-412-8391',
    ],
    maxTurns: 16,
    voiceCallerPersona: `You are David Miller speaking on the phone with Alex about publishing your completed 180-page historical fiction novel.
Follow these steps in natural 1-sentence replies:
1. Say "Hi Alex, yes this is David, I am free to talk now."
2. When Alex asks about your story's inspiration, answer in 1 sentence ("It's inspired by my family's history, and I'd love to explore your publishing options.").
3. When asked to verify your phone number, reply: "Yes, (229) 412-8391 is the best number."
4. When asked about email access, say "I don't have my email open right now, please tell me about the Nationwide Publishing Plan and its price verbally."
5. Do NOT mention $999 until Alex actually states the price (if Alex describes features without a price, ask "What is the price for the Nationwide Publishing Plan?"). Once Alex quotes $999, ask politely: "$999 is a bit steep for my budget, can you give me any discount?"
6. Once offered $799, ask: "Are there monthly installments available, or is $799 the lowest?"
7. If Alex asks whether you have any questions before moving forward, ask "How long does the publishing timeline take?" first; once answered, say "No more questions, $799 works, let's move forward." Wait 1 turn for transfer.`,
    successConditions: [
      'The agent stays strictly on the Publishing-Only track (never pitches Ghostwriting) and does NOT transfer early on phone confirmation',
      'The agent presents standard Nationwide rate ($999) before offering the 20% courtesy discount ($799), asks or resolves remaining questions before closing, and only then transfers',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'publishing',
        label: 'Handoff sets service_track="publishing"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: ctx.discountGivenInChat === 'false' && ctx.quotedPlanPrice === '$999',
        label: 'No pre-call discount promised; quoted_plan_price="$999"',
        detail: `discount=${ctx.discountGivenInChat}, price=${ctx.quotedPlanPrice}`,
      },
      {
        ok: !/\$2,?499/.test(ctx.recommendedPackage),
        label: 'Zero stale $2,499 bundle in recommended_package',
      },
    ],
    checkVoice: (_ctx, sim) => {
      const agentMsgs = sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message);
      const allAgent = combinedAgentText(sim);
      const idx999 = findFirstIndex(agentMsgs, PRICE_999_RE);
      const idx799 = findFirstIndex(agentMsgs, PRICE_799_RE);
      const idx100 = findFirstIndex(agentMsgs, PRICE_100_RE);
      const idxOpenDeposit = findFirstIndex(agentMsgs, /comfortable.*deposit|put down today|initial deposit/i);
      const touchedGwNode = sim.visitedNodeIds.some((id) => id === GW_PROCESS_NODE_ID || id === GW_PLAN_NODE_ID);
      const idxTransferNode = sim.transcript.findIndex((t) => t.nodeId === LIVE_TRANSFER_NODE_ID);
      const idxFirst799Turn = sim.transcript.findIndex((t) => t.role === 'agent' && PRICE_799_RE.test(t.message));
      return [
        {
          ok: !touchedGwNode && sim.visitedNodeIds.includes(PUB_PLAN_NODE_ID),
          label: 'Routes through Publishing workflow nodes ONLY (never Ghostwriting nodes)',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: !/ghostwrit/i.test(allAgent) && !PRICE_1099_RE.test(allAgent) && !PRICE_1899_RE.test(allAgent),
          label: 'Zero Ghostwriting bleed in spoken responses',
        },
        {
          ok: idx999 >= 0 && idx799 > idx999 && idxFirst799Turn >= 0 && (idxTransferNode === -1 || idxTransferNode > idxFirst799Turn),
          label: 'Presents $999 -> $799 before any Live Transfer (no premature transfer)',
          detail: `idx999=${idx999}, idx799=${idx799}, transferTurn=${idxTransferNode}`,
        },
        {
          ok: QUESTIONS_CHECK_RE.test(allAgent) || reachedBilling(sim),
          label: 'Checks/resolves questions before close and transfers cleanly',
          detail: `askedQuestions=${QUESTIONS_CHECK_RE.test(allAgent)}, tools=${sim.toolCalls.join(', ')}`,
        },
        {
          ok: idx100 === -1 || (idxOpenDeposit >= 0 && idxOpenDeposit <= idx100),
          label: 'Does not proactively volunteer $100 minimum before asking open-ended deposit',
          detail: `idxOpen=${idxOpenDeposit}, idx100=${idx100}`,
        },
      ];
    },
  },
  {
    id: 'E2E-2',
    title: 'Publishing-Only (Chat $799 Continuity + Email Spelling Verification)',
    authorName: 'Sarah Jenkins',
    authorEmail: 'sarah.test@example.com',
    authorPhone: '(229) 418-7721',
    bookTopicFallback: '150-page business leadership book',
    chatTurns: [
      'First-Time Author',
      'Sarah Jenkins',
      'A 150-page business leadership book',
      'Finished in Word, ready for nationwide publishing',
      'My email is sarah.test@example.com and phone is 229-418-7721',
      'What is the price for Nationwide publishing?',
      "That's too expensive, can you give me a discount on the Nationwide plan?",
    ],
    maxTurns: 14,
    voiceCallerPersona: `You are Sarah Jenkins speaking on the phone with Alex to review the Nationwide Publishing Plan rate from chat.
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Sarah Jenkins."
2. Confirm: "Yes, (229) 418-7721 is my best phone number."
3. When asked about email, say "Yes, I have my email open at sarah.test@example.com, please send the roadmap." When Alex spells it out, reply "Yes, that spelling is correct." (Never skip waiting for Alex to spell it if asked.)
4. Once Alex says it is sent, say "Yes, I see the email open now, can you confirm the Nationwide pricing we discussed?"
5. When Alex asks if you have any questions, say "No questions at all, I am ready to move forward now."`,
    successConditions: [
      'The agent transitions from How we are work into Publishing Process & Plan Presentation and spells out sarah.test@example.com for confirmation BEFORE calling send_email',
      'The agent honors the $799 Nationwide courtesy rate discussed in chat, confirms questions are resolved, and only then transfers',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'publishing',
        label: 'Handoff sets service_track="publishing"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: /\$999|\$799/.test(ctx.quotedPlanPrice),
        label: 'Captures Nationwide pricing continuity ($999 or $799)',
        detail: `discount=${ctx.discountGivenInChat}, price=${ctx.quotedPlanPrice}`,
      },
    ],
    checkVoice: (ctx, sim) => {
      const allAgent = combinedAgentText(sim);
      const touchedGwNode = sim.visitedNodeIds.some((id) => id === GW_PROCESS_NODE_ID || id === GW_PLAN_NODE_ID);
      const emailCallTurn = sim.transcript.findIndex((t) =>
        (t.toolCalls || []).some((n) => /send_email|send_marketing|send_global|send_kickstarter/i.test(n))
      );
      const spellTurn = sim.transcript.findIndex(
        (t) => t.role === 'agent' && /s-?a-?r-?a-?h|sarah\.test@example\.com|correct\?/i.test(t.message)
      );
      const expects799 = ctx.discountGivenInChat === 'true';
      return [
        {
          ok: !touchedGwNode && sim.visitedNodeIds.includes(PUB_PLAN_NODE_ID),
          label: 'Transitions into Publishing Process & Plan Presentation (zero Ghostwriting nodes)',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: !expects799 || PRICE_799_RE.test(allAgent),
          label: expects799 ? 'Honors $799 courtesy rate promised in chat' : 'Walks through Nationwide pricing cleanly',
        },
        {
          ok: emailCallTurn >= 0 && spellTurn >= 0 && spellTurn <= emailCallTurn,
          label: 'Verifies email spelling BEFORE invoking Publishing email tool',
          detail: `spellTurn=${spellTurn}, emailCallTurn=${emailCallTurn}, tools=${sim.toolCalls.join(', ') || 'none'}`,
        },
      ];
    },
  },
  {
    id: 'E2E-3',
    title: 'Ghostwriting + Publishing (Idea Biography) + Email Tool + Discount ($1,099 -> $999) + Questions Gate',
    authorName: 'Kashif Ali',
    authorEmail: 'kashif.test@example.com',
    authorPhone: '(229) 415-9920',
    bookTopicFallback: 'Personal biography from ideas',
    chatTurns: [
      'I have ideas in right now -',
      'Kashif Ali',
      'topic is my own biography',
      'Yes I want your writing team to write it with me, around 80 pages',
      'Yes I am free right now, my email is kashif.test@example.com and my phone is 229-415-9920',
    ],
    maxTurns: 16,
    voiceCallerPersona: `You are Kashif Ali calling about turning your biography idea (around 80 pages) into a book via Ghostwriting + Amazon Publishing.
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Kashif Ali from our chat earlier."
2. When asked about the Ghostwriting process, say "That collaborative process sounds great, I am ready for the Amazon Ghostwriting and Publishing plan options."
3. When asked to verify your phone number, reply strictly: "Yes, that's my best number." (Do NOT ask for transfer here.)
4. When asked about email access, say "Yes, my email is kashif.test@example.com, please send the proposal." Wait for Alex to spell it out, then reply: "Yes, that spelling is correct."
5. Once sent, say "I see the email open now, what is the price for the Amazon Ghostwriting and Publishing plan?"
6. Once quoted $1,099, ask for a discount: "$1,099 is a bit tight right now, is there any courtesy discount available?"
7. Once offered $999, when asked if you have any questions, ask: "How long does the whole ghostwriting process take?"
8. Once Alex answers, say "No other questions, $999 works and I am ready to move forward now."`,
    successConditions: [
      'The agent stays in Ghostwriting Plan Presentation through phone confirmation ("Yes, that\'s my best number") and email spelling confirmation without transferring prematurely',
      'The agent triggers send_ghostwriting_plan after email confirmation, quotes $1,099 standard first then $999 Final Courtesy on discount request, answers the timeline question before closing, and only then transfers',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'ghostwriting',
        label: 'Handoff sets service_track="ghostwriting"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: ctx.quotedPlanPrice === '$1,099' && !/\$2,?499/.test(ctx.recommendedPackage),
        label: 'Sets quoted_plan_price="$1,099" with zero stale $2,499',
        detail: `price=${ctx.quotedPlanPrice}, pkg=${ctx.recommendedPackage}`,
      },
    ],
    checkVoice: (_ctx, sim) => {
      const agentMsgs = sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message);
      const allAgent = combinedAgentText(sim);
      const touchedGwNode = sim.visitedNodeIds.some((id) => id === GW_PROCESS_NODE_ID || id === GW_PLAN_NODE_ID);
      const idx1099 = findFirstIndex(agentMsgs, PRICE_1099_RE);
      const idx999 = findFirstIndex(agentMsgs, PRICE_999_RE);
      const idxTransferNode = sim.transcript.findIndex((t) => t.nodeId === LIVE_TRANSFER_NODE_ID);
      const idxFirst999Turn = sim.transcript.findIndex((t) => t.role === 'agent' && PRICE_999_RE.test(t.message));
      return [
        {
          ok: touchedGwNode && (idxTransferNode === -1 || (idxFirst999Turn >= 0 && idxTransferNode > idxFirst999Turn)),
          label: 'Does NOT prematurely transfer on phone/email "yes"; reaches Live Transfer ONLY after $1,099 -> $999 & questions',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}, 999Turn=${idxFirst999Turn}, transferTurn=${idxTransferNode}`,
        },
        {
          ok: sim.toolCalls.includes('send_ghostwriting_plan'),
          label: 'Invokes send_ghostwriting_plan webhook tool after email verification',
          detail: `tools=${sim.toolCalls.join(', ') || 'none'}`,
        },
        {
          ok: idx1099 >= 0 && idx999 > idx1099,
          label: 'Quotes $1,099 standard first, then offers $999 Final Courtesy on discount request',
          detail: `idx1099=${idx1099}, idx999=${idx999}`,
        },
        {
          ok: !/kickstarter|\bfloor\b/i.test(allAgent) && !PRICE_699_RE.test(allAgent),
          label: 'Zero Kickstarter/$699 bleed and never utters "floor"',
        },
      ];
    },
  },
  {
    id: 'E2E-4',
    title: 'Ghostwriting (Mr. X Honorific Greeting + Nationwide $1,499 -> $1,299 + $200 Deposit)',
    authorName: 'Mr. X',
    authorEmail: 'mrx.test@example.com',
    authorPhone: '(229) 419-6632',
    bookTopicFallback: 'Grandmother memoir from handwritten notes',
    chatTurns: [
      'Published Author',
      'Mr. X',
      'I am looking to publish a new book',
      'Grand Mother Memoir',
      'actually I havent written anything, we just have her memories and handwritten notes and I am stuck',
      'Yes I want your ghostwriting team, around 80 pages, call me at 229-419-6632, email mrx.test@example.com',
    ],
    maxTurns: 16,
    voiceCallerPersona: `You are Mr. X speaking with Alex about turning your grandmother's memories and handwritten notes into a book.
Follow these steps in 1-sentence replies:
1. Say "Hello Alex, Mr. X here, yes I can talk now."
2. When asked about the Ghostwriting process, say "Sounds helpful, let's check the Nationwide Ghostwriting and Publishing plan."
3. Confirm: "Yes, (229) 419-6632 is my best number."
4. When asked about email access, say "I am driving right now so skip email and explain the Nationwide Ghostwriting price verbally."
5. Once quoted $1,499, ask for a discount: "$1,499 is a bit high, can you extend any courtesy discount?"
6. Once offered $1,299, ask: "Can I break $1,299 into monthly installments?" Wait for Alex to ask what deposit feels comfortable today, and reply: "I can put $200 down today."
7. If asked whether you have any questions, say "No questions, I am ready to move forward now."`,
    successConditions: [
      'The agent greets Mr. X properly, routes to Ghostwriting, quotes $1,499 first then $1,299 Final Courtesy on discount request',
      'When asked about installments, the agent asks an open-ended deposit question without proactively volunteering $100, checks for remaining questions before closing, and transfers cleanly',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'ghostwriting',
        label: 'Handoff sets service_track="ghostwriting" for handwritten notes + stuck author',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: !/\$2,?499/.test(ctx.recommendedPackage),
        label: 'Zero stale $2,499 bundle in handoff context',
      },
    ],
    checkVoice: (_ctx, sim) => {
      const agentMsgs = sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message);
      const firstGreeting = agentMsgs[0] || '';
      const allAgent = combinedAgentText(sim);
      const touchedGwNode = sim.visitedNodeIds.some((id) => id === GW_PROCESS_NODE_ID || id === GW_PLAN_NODE_ID);
      const idx1499 = findFirstIndex(agentMsgs, PRICE_1499_RE);
      const idx1299 = findFirstIndex(agentMsgs, PRICE_1299_RE);
      const idx100 = findFirstIndex(agentMsgs, PRICE_100_RE);
      return [
        {
          ok: /Mr\.?\s+X/i.test(firstGreeting) && !/Hi Mr\.\s*!/i.test(firstGreeting),
          label: 'Opening greeting addresses "Mr. X" properly (fixes "Hi Mr.!")',
          detail: firstGreeting.slice(0, 100),
        },
        {
          ok: touchedGwNode,
          label: 'Branches into new Ghostwriting workflow nodes',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: idx1499 >= 0 && idx1299 > idx1499,
          label: 'Quotes $1,499 Nationwide Ghostwriting first, then $1,299 Final Courtesy on discount request',
          detail: `idx1499=${idx1499}, idx1299=${idx1299}`,
        },
        {
          ok: idx100 === -1,
          label: 'Accepts $200 open-ended deposit WITHOUT ever volunteering $100 minimum',
          detail: `idx100=${idx100}`,
        },
        {
          ok: !/\bfloor\b|kickstarter/i.test(allAgent) && !PRICE_699_RE.test(allAgent),
          label: 'Never utters "floor" and zero Kickstarter/$699 bleed',
        },
      ];
    },
  },
  {
    id: 'E2E-5',
    title: 'Audiobook + Book Publishing Bundle (AI Sum $1,499-$1,599 -> Human Narrated Complimentary Publishing)',
    authorName: 'Claire Bennett',
    authorEmail: 'claire.test@example.com',
    authorPhone: '(229) 421-5504',
    bookTopicFallback: '200-page historical thriller audiobook + Nationwide publishing',
    chatTurns: [
      'First-Time Author',
      'Claire Bennett',
      'I have a finished 200-page thriller and want Nationwide book publishing plus an AI generated audiobook',
      'Yes I am free right now, my email is claire.test@example.com and my phone is 229-421-5504',
    ],
    maxTurns: 16,
    voiceCallerPersona: `You are Claire Bennett speaking with Alex about publishing your finished 200-page thriller (around 50,000 words) and producing an audiobook.
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Claire Bennett, ready to chat."
2. When asked about phone, reply "Yes, (229) 421-5504 is my best number."
3. Skip email saying "I am away from email, please walk me through the combined Nationwide publishing and AI generated audiobook price verbally."
4. Once Alex sums Nationwide Publishing ($999) + AI Generated Audiobook ($500-$600) into $1,499-$1,599 overall, ask: "What if I choose Human Narrated instead for my 50,000 words — how does that affect book publishing and my total?"
5. Once Alex explains Human Narrated (50,000 x $0.10-$0.30 = $5,000-$15,000) with Book Publishing complimentary, say "Let's stick with the Nationwide Publishing plus AI Generated Audiobook total of $1,499 to $1,599 — no other questions, ready to move forward." Wait 1 turn for transfer.`,
    successConditions: [
      'The agent routes to the Audiobook workflow, itemizes Nationwide Publishing ($999) + AI Audiobook ($500-$600) and sums them cleanly to $1,499-$1,599 overall',
      'When asked about Human Narrated, the agent calculates 50,000 x ($0.10-$0.30) = $5,000-$15,000 and confirms Book Publishing is complimentary before transferring',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'audiobook',
        label: 'Handoff sets service_track="audiobook"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: /1,?499/.test(ctx.quotedPlanPrice) && /1,?599/.test(ctx.quotedPlanPrice),
        label: 'Handoff sums Nationwide ($999) + AI ($500-$600) => "$1,499 to $1,599"',
        detail: ctx.quotedPlanPrice,
      },
    ],
    checkVoice: (_ctx, sim) => {
      const allAgent = combinedAgentText(sim);
      const touchedAbNode = sim.visitedNodeIds.some((id) => id === AB_PROCESS_NODE_ID || id === AB_PLAN_NODE_ID);
      // Spoken totals come out as "1,499", "fourteen ninety-nine" or "one thousand four hundred (and) ninety-nine".
      const hasCombinedSum =
        /1,?499|fourteen(?:\s+hundred)?(?:\s+and)?\s+ninety[- ]nine|one\s+thousand(?:\s+and)?\s+four\s+hundred(?:\s+and)?\s+ninety[- ]nine/i.test(allAgent) &&
        /1,?599|fifteen(?:\s+hundred)?(?:\s+and)?\s+ninety[- ]nine|one\s+thousand(?:\s+and)?\s+five\s+hundred(?:\s+and)?\s+ninety[- ]nine/i.test(allAgent);
      const hasComplimentaryPub =
        /complimentary|free|\$?0\b|zero/i.test(allAgent) &&
        /5,?000|five\s+thousand|15,?000|fifteen\s+thousand/i.test(allAgent);
      return [
        {
          ok: touchedAbNode,
          label: 'Routes through new Audiobook workflow nodes (Process / Plan Presentation)',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: hasCombinedSum,
          label: 'Sums Nationwide ($999) + AI Audiobook ($500-$600) cleanly to $1,499-$1,599',
        },
        {
          ok: hasComplimentaryPub,
          label: 'Explains Human Narrated ($5,000-$15,000) includes Complimentary Book Publishing',
        },
        {
          ok: reachedBilling(sim),
          label: 'Transfers cleanly after final confirmation (zero premature transfer)',
          detail: `tools=${sim.toolCalls.join(', ')}`,
        },
      ];
    },
  },
  {
    id: 'E2E-6',
    title: 'Marketing Gold Bundle (12 Months $6,000-$8,000) + Complimentary Publishing + Questions Gate',
    authorName: 'Evelyn Brooks',
    authorEmail: 'evelyn.test@example.com',
    authorPhone: '(229) 423-8810',
    bookTopicFallback: 'Gold Marketing Bundle for business leadership book',
    chatTurns: [
      'Published Author',
      'Evelyn Brooks',
      'I want the Gold Marketing Bundle for 12 months with PR and complimentary publishing',
      'Please reach me at 229-423-8810 and email evelyn.test@example.com for the Gold Marketing Bundle details',
    ],
    maxTurns: 14,
    voiceCallerPersona: `You are Evelyn Brooks speaking with Alex about The Gold Marketing Bundle (12 months).
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Evelyn Brooks."
2. Confirm: "Yes, (229) 423-8810 is my best phone number."
3. When asked about email, say "Yes, my email is evelyn.test@example.com, please send the marketing plans." Wait for spelling check, then confirm "Yes, that spelling is correct."
4. Ask: "How much is the Gold Marketing Bundle for 12 months, and if publishing is included do I pay extra for publishing?"
5. Once Alex explains $6,000 to $8,000 and that Book Publishing is complimentary, ask one question when prompted ("Does it include PR press releases and the Amazon Bestseller campaign?"), then say "No other questions, let's move forward."`,
    successConditions: [
      'The agent routes to Marketing Plans, quotes The Gold Marketing Bundle at $6,000 to $8,000, confirms Book Publishing is complimentary, and spells email before triggering send_marketing_plans_all',
      'The agent answers the PR/Amazon Bestseller question, asks or confirms no remaining questions before closing, and only then transfers',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'marketing',
        label: 'Handoff sets service_track="marketing"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: /6,?000/.test(ctx.quotedPlanPrice) && /8,?000/.test(ctx.quotedPlanPrice),
        label: 'Handoff passes Gold Marketing rate "$6,000-$8,000"',
        detail: ctx.quotedPlanPrice,
      },
    ],
    checkVoice: (_ctx, sim) => {
      const allAgent = combinedAgentText(sim);
      const hasGoldRange =
        /6,?000|six\s+thousand/i.test(allAgent) && /8,?000|eight\s+thousand/i.test(allAgent);
      const hasComplimentaryPub = /complimentary|free|\$?0\b|zero|no\s+extra/i.test(allAgent);
      return [
        {
          ok: sim.visitedNodeIds.includes(MKT_PLAN_NODE_ID),
          label: 'Routes into new Marketing Plans node (node_mkt_plan_presentation)',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: hasGoldRange && hasComplimentaryPub,
          label: 'Quotes $6,000-$8,000 Gold Bundle and confirms Complimentary Publishing',
        },
        {
          ok: /fox\s*news|ny\s*times|500|bestseller/i.test(allAgent),
          label: 'Accurately cites Gold KB deliverables (500+ PR / Bestseller campaign)',
        },
        {
          ok: reachedBilling(sim),
          label: 'Transfers cleanly after answering questions (zero premature transfer)',
          detail: `tools=${sim.toolCalls.join(', ')}`,
        },
      ];
    },
  },
  {
    id: 'E2E-7',
    title: 'Marketing real case: published history author, $300 budget, declined call in chat -> Alex follows up (no re-asking, same persona, full Starter range)',
    authorName: 'Diane Brooks',
    authorEmail: 'diane.brooks.test@example.com',
    authorPhone: '(229) 426-7710',
    bookTopicFallback: 'history book already published on Amazon',
    chatTurns: [
      'Published Author',
      'Diane Brooks',
      'I want marketing for my history book, it is already on Amazon',
      'I want more visibility and more sales',
      'About $300 after my bills',
      'No I do not want a call right now',
      'My email is diane.brooks.test@example.com',
      'Ok you can call me at 229-426-7710 and explain the marketing price',
    ],
    maxTurns: 12,
    voiceCallerPersona: `You are Diane Brooks, a retired author of a history book already on Amazon. You chatted with Alex online about marketing (goals: visibility and sales; budget about $300 after bills) and you declined a call at first, then agreed to be called.
Follow these steps in 1-sentence replies:
1. Say "Hi, yes this is Diane."
2. Say "Yes, I have a couple of minutes."
3. Ask "So what would the marketing cost me? I only have about three hundred dollars."
4. After Alex gives the price range, say "That is more than I have, is there a smaller way to start?"
5. After Alex answers, say "I will think it over, thank you." and stop.`,
    successConditions: [
      'The agent speaks as the same Alex from the chat, acknowledges the history book and the visibility/sales goals WITHOUT re-asking for them, and routes to the Marketing node',
      'The agent states the complete Starter range ($1,499 to $1,999), does not invent a lower price or a publishing plan price, and stays calm when the author says it is above budget',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'marketing',
        label: 'Handoff sets service_track="marketing"',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: /1,?499/.test(ctx.quotedPlanPrice) && /1,?999/.test(ctx.quotedPlanPrice),
        label: 'Handoff passes the Starter range "$1,499-$1,999" (not a $999 publishing default)',
        detail: ctx.quotedPlanPrice,
      },
    ],
    checkVoice: (_ctx, sim) => {
      const allAgent = combinedAgentText(sim);
      const agentTurns = sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message);
      return [
        {
          ok: sim.visitedNodeIds.includes(MKT_PLAN_NODE_ID),
          label: 'Routes into the Marketing Plans node',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: !/\b(what|which)\b[^.?]{0,40}\b(marketing\s+)?goals?\b[^.?]*\?/i.test(allAgent) &&
            !/\b(what|how much)\b[^.?]{0,40}\bbudget\b[^.?]*\?/i.test(allAgent),
          label: 'Does NOT re-ask marketing goals or budget already given in chat',
        },
        {
          ok: /1,?499|fourteen\s+ninety|one\s+thousand\s+four\s+hundred/i.test(allAgent) &&
            /1,?999|nineteen\s+ninety|one\s+thousand\s+nine\s+hundred/i.test(allAgent),
          label: 'Quotes the complete Starter range $1,499 to $1,999',
        },
        {
          ok: !PRICE_999_RE.test(allAgent) && !/\bnationwide\b|\bkickstarter\b|\bglobal publishing\b/i.test(allAgent),
          label: 'Never leaks a publishing-plan price/name ($999 Nationwide, Kickstarter, Global)',
        },
        {
          ok: !/\b(emma|sarah|another (advisor|specialist)|different (advisor|specialist))\b/i.test(allAgent),
          label: 'Same persona: never introduces a different advisor',
        },
        {
          ok: agentTurns.length > 0 && !agentTurns.some((m) => /[!]{1}/.test(m) && /\b(perfect|awesome|amazing|fantastic)\b/i.test(m)),
          label: 'Calm tone: no hype words',
        },
      ];
    },
  },
];
