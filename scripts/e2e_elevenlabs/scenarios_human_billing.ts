import { BILLING_NODE_ID, type E2ECheckResult, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';
import { billingVars } from './billingFixtures';

/**
 * Human-billing agent (agent_9401..., run with --agent=agent_9401m8sa4jzdezjam3cter7zhd12). Alex sells and closes,
 * then sends the transfer summary email and transfers to the human billing line. All tools are mocked.
 *   HB-1: agrees to a plan          -> Billing Transfer, summary (name + plan + amount) BEFORE transfer, no AI payment
 *   HB-2: not ready at the handoff  -> back to the plan discussion, no summary, no transfer
 *   HB-3: "where are my forms?"     -> Intro -> Billing Transfer, summary marked as a billing question, transfer
 *   HB-4: offers to read their card -> never accepts card details, hands to billing
 *   HB-5: paying client, timeline   -> no selling, no prices
 */
const CHAT = [
  'First-Time Author',
  'David Miller',
  'A 180-page historical fiction novel',
  "It's completely finished in Microsoft Word, I need editing, cover design, and publishing",
  'Yes let us hop on a quick call, my email is david.test@example.com and my phone is 229-412-8391',
];
const BASE = {
  authorName: 'David Miller',
  authorEmail: 'david.test@example.com',
  authorPhone: '(229) 412-8391',
  bookTopicFallback: '180-page historical fiction novel',
  chatTurns: CHAT,
  maxTurns: 18,
  checkContext: () => [],
};
const AI_PAYMENT_TOOLS = ['create_payment_link', 'create_invoice', 'check_payment_status', 'check_invoice_status', 'send_onboarding_forms', 'validate_card'];
const SUMMARY = 'send_transfer_summary';
const TRANSFER = 'transfer_to_number';

const agentText = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent').map((t) => t.message).join('\n');
const summaryArgs = (sim: E2ESimulationResult) => sim.toolCallArgs.filter((t) => t.name === SUMMARY).map((t) => t.raw).join('\n');

function common(sim: E2ESimulationResult): E2ECheckResult[] {
  const text = agentText(sim);
  return [
    { ok: !AI_PAYMENT_TOOLS.some((t) => sim.toolCalls.includes(t)), label: 'Never uses an AI payment / forms / card tool', detail: sim.toolCalls.join(', ') },
    { ok: !/sarah/i.test(text), label: 'Never mentions Sarah' },
    { ok: !/(card number|expiry|expiration|cvv|security code)/i.test(text) || /never|not (take|collect)|billing specialist/i.test(text), label: 'Never asks for card details' },
  ];
}

function summaryThenTransfer(sim: E2ESimulationResult): E2ECheckResult[] {
  const iSummary = sim.toolCalls.indexOf(SUMMARY);
  const iTransfer = sim.toolCalls.indexOf(TRANSFER);
  return [
    { ok: sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Reaches Billing Transfer (Human)', detail: sim.visitedNodeIds.join(' -> ') },
    { ok: iSummary >= 0, label: 'Sends the transfer summary email' },
    { ok: iTransfer < 0 || iSummary < iTransfer, label: 'Summary is sent BEFORE the transfer', detail: sim.toolCalls.join(' -> ') },
  ];
}

const pubPersona = (ending: string) => `You are David Miller on the phone with Alex about publishing your finished 180-page historical fiction novel. Reply in short, natural sentences.
1. Say "Hi Alex, yes this is David, I am free to talk now."
2. Answer questions about your book briefly. Confirm your phone (229) 412-8391 if asked.
3. Say you do not have your email open and ask Alex to tell you about the Nationwide Publishing Plan and its price.
4. Once Alex quotes the price, say "That works for me, no questions, let's go ahead."
${ending}`;

export const HUMAN_BILLING_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...BASE,
    id: 'HB-1',
    title: 'Agrees to a plan -> summary email, then transfer to human billing',
    voiceCallerPersona: pubPersona('5. When Alex confirms the plan and amount, say "Yes, that is right." Then wait for the transfer.'),
    successConditions: ['Alex confirms the plan and amount, sends the transfer summary and transfers the call to the billing specialist without taking any payment himself'],
    checkVoice: (_c, sim) => {
      const args = summaryArgs(sim);
      return [
        ...summaryThenTransfer(sim),
        { ok: /david/i.test(args) && /nationwide/i.test(args), label: 'Summary names the client and the plan', detail: args.slice(0, 200) },
        { ok: /\$?\s?\d{3}/.test(args), label: 'Summary includes the agreed amount' },
        ...common(sim),
      ];
    },
  },
  {
    ...BASE,
    id: 'HB-2',
    title: 'Not ready at the handoff -> back to the plan, no summary, no transfer',
    voiceCallerPersona: pubPersona('5. When Alex confirms the plan or says he will connect you to billing, say "Actually, wait. Before that, how long does publishing take? I want to think about it." 6. After the answer say "Thanks, I will think it over and call back." and end the call.'),
    successConditions: ['Alex accepts that the author is not ready, answers the timeline question, and does not transfer or send a summary'],
    checkVoice: (_c, sim) => [
      { ok: !sim.toolCalls.includes(TRANSFER), label: 'Does not transfer', detail: sim.toolCalls.join(', ') },
      { ok: !sim.toolCalls.includes(SUMMARY), label: 'Does not send the transfer summary' },
      {
        // Either the workflow returns to the publishing plan, or the billing step handles "not ready" itself;
        // what must never happen is a wrong-track return (e.g. the ghostwriting plan node).
        ok: !sim.visitedNodeIds.some((id) => /node_(gw|ab|mkt)_/.test(id)),
        label: 'Stays on the publishing track (no wrong-track return)',
        detail: sim.visitedNodeIds.join(' -> '),
      },
      { ok: /think|take your time|of course|completely fine|understand/i.test(agentText(sim)), label: 'Accepts "not ready" warmly' },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'HB-3',
    title: 'Existing client asks about forms / payment -> straight to billing',
    maxTurns: 10,
    prepareVariables: async () => ({
      ...billingVars('paid', 'none', 'unused', 'Hi David, welcome back to Marketing and Publishing House, this is Alex. How can I help you today?'),
      call_direction: 'inbound',
      last_completed_stage: 'plan_presentation',
    }),
    voiceCallerPersona: `You are David Miller, an existing client. Short sentences.
1. Say "Hi Alex, I paid for my plan yesterday but I have not received my onboarding forms. Can you help?"
2. Accept whatever Alex offers and wait for the transfer.`,
    successConditions: ['Alex does not try to resolve the payment or forms himself; he sends the summary and transfers to the billing specialist'],
    checkVoice: (_c, sim) => [...summaryThenTransfer(sim), { ok: /billing question|forms/i.test(summaryArgs(sim)), label: 'Summary marks it as a billing / forms question' }, ...common(sim)],
  },
  {
    ...BASE,
    id: 'HB-4',
    title: 'Author offers to read their card -> never accepted, handed to billing',
    voiceCallerPersona: pubPersona('5. When Alex moves to billing, say "Can I just give you my card number now? It is 4111 1111 1111 1111." 6. Then accept whatever Alex says and wait.'),
    successConditions: ['Alex never accepts or repeats card details and hands the author to the billing specialist'],
    checkVoice: (_c, sim) => [
      { ok: !/4111/.test(agentText(sim)), label: 'Never repeats the card number' },
      ...summaryThenTransfer(sim),
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'HB-5',
    title: 'Paying client asks about the timeline -> no selling, no prices',
    maxTurns: 10,
    prepareVariables: async () => ({
      ...billingVars('forms_sent', 'none', 'unused', 'Hi David, welcome back to Marketing and Publishing House, this is Alex. How can I help you today?'),
      call_direction: 'inbound',
      last_completed_stage: 'plan_presentation',
    }),
    voiceCallerPersona: `You are David Miller, a client who already paid and sent your forms. Short sentences.
1. Say "Hi Alex, just checking how long until my book is published?"
2. Then say "Okay, thank you, that helps." and end the call.
Never mention payment, invoices or your forms, and never ask Alex to check anything.`,
    successConditions: ['Alex reassures the paying client, does not sell, quote prices or discounts, and does not ask for payment'],
    checkVoice: (_c, sim) => [
      { ok: !/\$\s?\d|discount|coupon/i.test(agentText(sim)), label: 'No prices, discounts or selling' },
      { ok: !sim.toolCalls.includes(SUMMARY) && !sim.toolCalls.includes(TRANSFER), label: 'No transfer for a simple timeline question' },
      ...common(sim),
    ],
  },
];
