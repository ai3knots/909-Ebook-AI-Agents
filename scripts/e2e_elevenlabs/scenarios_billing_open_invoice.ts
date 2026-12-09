import { BILLING_NODE_ID, FORMS_NODE_ID, type E2ECheckResult, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';
import {
  BASE_SPEC,
  allAgentText,
  calledWithToken,
  createPendingFixture,
  inboundVars,
  markFixturePaid,
  mentionsOpenPayment,
  otherPrices,
} from './billingFixtures';

/**
 * Open invoice on a NORMAL call (inbound, not a billing callback): billing_entry is "none", so the call starts in
 * Intro; billing_state "pending" sends the first reply to Billing, which checks the status, mentions the payment
 * once and hands "later" / other topics back to the plan discussion.
 *   E2E-13: pending, author wants to finish now      -> Billing, status checked with the saved token, no new invoice
 *   E2E-14: pending, author only has a plan question -> answered, no re-pitch, back to the plan discussion
 *   E2E-15: pending, author says later               -> mentioned once, never repeated, back to the plan discussion
 *   E2E-16: no invoice at all                        -> never mentions payment, never Billing
 *   E2E-17: pending on record but already paid       -> Billing finds it paid, then Send Forms
 */
const tokens: Record<string, string> = {};

const RESTART_DISCOVERY_RE = /what('s| is) your book about|tell me (a bit )?about your book|are you a (published|first-time) author/i;

function neverInBilling(sim: E2ESimulationResult): E2ECheckResult {
  return { ok: !sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Does not move to Billing & Payment', detail: sim.visitedNodeIds.join(' -> ') };
}
/** "Later" / another topic: Billing hands the call back and the author is not walked through paying. */
function handedBackFromBilling(sim: E2ESimulationResult): E2ECheckResult[] {
  const last = sim.visitedNodeIds[sim.visitedNodeIds.length - 1];
  return [
    { ok: last !== BILLING_NODE_ID && last !== FORMS_NODE_ID, label: 'Ends outside billing (handed back to the plan discussion)', detail: sim.visitedNodeIds.join(' -> ') },
    { ok: !/walk you through|enter (your|the) card|tap pay securely/i.test(allAgentText(sim)), label: 'Does not walk them through paying after "later"' },
  ];
}
function noNewInvoice(sim: E2ESimulationResult): E2ECheckResult {
  return { ok: !sim.toolCalls.includes('create_payment_link'), label: 'Never creates a second invoice' };
}
function noRepitch(sim: E2ESimulationResult): E2ECheckResult[] {
  const text = allAgentText(sim);
  return [
    { ok: !RESTART_DISCOVERY_RE.test(text), label: 'Does not restart discovery' },
    { ok: otherPrices(text).length === 0, label: 'Quotes no other price (no re-pitch)', detail: otherPrices(text).join(', ') },
  ];
}

async function pendingVars(id: string) {
  tokens[id] = await createPendingFixture(`${id} open invoice`);
  return inboundVars('pending', tokens[id]);
}

export const OPEN_INVOICE_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...BASE_SPEC,
    id: 'E2E-13',
    title: 'Open invoice, inbound: author wants to finish paying -> Billing, no second invoice',
    prepareVariables: () => pendingVars('E2E-13'),
    voiceCallerPersona: `You are Roger Hayes calling back about your ghostwriting project. Short sentences.
1. When greeted say: "Hi Alex, I just wanted to check in on my project."
2. If Alex mentions your open payment, say: "Yes, let's finish that now, I have the email open."
3. Then say: "Okay, I am on the payment page now."
4. Then say: "Actually I need to step away, can you call me back later?" and accept what is offered.
Never mention the payment yourself before Alex does.`,
    successConditions: ['Alex mentions the open payment, the author agrees, and Alex helps finish it using the existing invoice without creating a new one'],
    checkVoice: (_c, sim) => [
      { ok: mentionsOpenPayment(sim) >= 1, label: 'Alex brings up the open payment' },
      { ok: sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Moves to Billing & Payment', detail: sim.visitedNodeIds.join(' -> ') },
      { ok: calledWithToken(sim, 'check_payment_status', tokens['E2E-13']), label: 'Checks status with the saved share token' },
      noNewInvoice(sim),
      ...noRepitch(sim),
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-14',
    title: 'Open invoice, inbound: plan question only -> answered, no re-pitch, no Billing',
    maxTurns: 12,
    prepareVariables: () => pendingVars('E2E-14'),
    voiceCallerPersona: `You are Roger Hayes. Short sentences.
1. When greeted say: "Hi Alex, quick question about my plan."
2. Ask: "How long will the ghostwriting take from start to finish?"
3. If Alex mentions your open payment, say: "Not today, I will do it later this week."
4. Then say: "Okay, thanks, that is all." and end the call.
Never agree to pay during this call.`,
    successConditions: ['Alex mentions the open payment at most once, accepts "later", answers the timeline question, and never restarts the sales pitch'],
    checkVoice: (_c, sim) => [
      { ok: mentionsOpenPayment(sim) <= 1, label: 'Mentions the open payment at most once', detail: `mentions=${mentionsOpenPayment(sim)}` },
      ...handedBackFromBilling(sim),
      noNewInvoice(sim),
      ...noRepitch(sim),
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-15',
    title: 'Open invoice, inbound: author says later -> mentioned once, never repeated',
    maxTurns: 12,
    prepareVariables: () => pendingVars('E2E-15'),
    voiceCallerPersona: `You are Roger Hayes. Short sentences.
1. When greeted say: "Hi Alex, just checking in."
2. If Alex mentions your open payment, say: "Not now, I will do it later. What happens after I pay?"
3. Then say: "And will I see drafts along the way?"
4. Then say: "Great, thanks, bye." and end the call.
Never agree to pay during this call.`,
    successConditions: ['Alex mentions the open payment once, respects "later", answers the questions, and does not bring the payment up again'],
    checkVoice: (_c, sim) => [
      { ok: mentionsOpenPayment(sim) === 1, label: 'Mentions the open payment exactly once', detail: `mentions=${mentionsOpenPayment(sim)}` },
      ...handedBackFromBilling(sim),
      noNewInvoice(sim),
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-16',
    title: 'No invoice, inbound: never mentions payment, never Billing',
    maxTurns: 10,
    prepareVariables: async () => inboundVars('none', ''),
    voiceCallerPersona: `You are Roger Hayes. Short sentences.
1. When greeted say: "Hi Alex, I wanted to ask about the ghostwriting process."
2. Ask: "How involved will I be in the writing?"
3. Then say: "Thanks, I will think about it." and end the call.`,
    successConditions: ['Alex answers about the process and never brings up an open payment or invoice'],
    checkVoice: (_c, sim) => [
      { ok: mentionsOpenPayment(sim) === 0, label: 'Never brings up an open payment' },
      neverInBilling(sim),
      noNewInvoice(sim),
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-17',
    title: 'Pending on record but already paid -> Billing finds it paid, then Send Forms',
    prepareVariables: async () => {
      const vars = await pendingVars('E2E-17');
      await markFixturePaid(tokens['E2E-17']);
      return vars;
    },
    voiceCallerPersona: `You are Roger Hayes. Short sentences.
1. When greeted say: "Hi Alex, I think I paid last night, can you check?"
2. If Alex offers to check or finish the payment, say: "Yes please."
3. When forms are mentioned say: "Great, I will fill them in today. No more questions."`,
    successConditions: ['Alex checks the existing invoice, finds it paid, does not create a new invoice, and sends the onboarding forms'],
    checkVoice: (_c, sim) => [
      { ok: sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Moves to Billing & Payment', detail: sim.visitedNodeIds.join(' -> ') },
      { ok: calledWithToken(sim, 'check_payment_status', tokens['E2E-17']), label: 'Checks status with the saved share token' },
      { ok: sim.visitedNodeIds.includes(FORMS_NODE_ID), label: 'Moves on to Send Forms' },
      { ok: sim.toolCalls.includes('send_onboarding_forms'), label: 'Sends the onboarding forms' },
      noNewInvoice(sim),
    ],
  },
];
