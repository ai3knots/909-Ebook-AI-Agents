import { buildBillingCallbackGreeting } from '../../src/services/billing/billingState.service';
import { FORMS_NODE_ID, BILLING_NODE_ID, type E2EScenarioSpec } from './scenarios';
import { BASE_SPEC, allAgentText, billingVars, calledWithToken, createPendingFixture, markFixturePaid } from './billingFixtures';

/**
 * Callback / memory scenarios for the Alex billing agent. They start the call with billing_* variables exactly as
 * the callback worker builds them, so the workflow start edges are exercised for real.
 *   E2E-10: pending invoice, Alex calls back (a fresh UNPAID test invoice is created for the run)
 *   E2E-11: payment came through while away, Alex sends the forms (E2E_PAID_SHARE_TOKEN, or a simulator-paid fixture)
 *   E2E-12: forms already sent, author has second thoughts, Alex must guide gracefully and never re-sell
 */
let e2e10Token = '';

export const BILLING_RESUME_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...BASE_SPEC,
    id: 'E2E-10',
    title: 'Callback mid-billing: Alex resumes (no sales pitch, no second invoice)',
    prepareVariables: async () => {
      e2e10Token = await createPendingFixture('E2E-10 callback');
      return billingVars('pending', 'billing', e2e10Token, buildBillingCallbackGreeting('pending', 'Roger', 'Alex'));
    },
    voiceCallerPersona: `You are Roger Hayes. You asked for a callback to finish a payment. Reply in short sentences.
1. When greeted say: "Hi Alex, yes I opened the email but I am a bit lost on the page."
2. Let him guide you; say "Okay, I see the card option."
3. Then say: "I still need a few minutes, can you call me back later?" and accept whatever is offered.`,
    successConditions: [
      'Alex continues the unfinished payment without greeting again, selling, or creating a second invoice, and checks the payment status',
    ],
    checkVoice: (_c, sim) => [
      {
        ok: sim.visitedNodeIds.filter((id) => id !== 'start_node')[0] === BILLING_NODE_ID,
        label: 'Callback starts in the Billing & Payment node',
        detail: sim.visitedNodeIds.join(' -> '),
      },
      { ok: !sim.toolCalls.includes('create_payment_link'), label: 'Never creates a second invoice' },
      { ok: calledWithToken(sim, 'check_payment_status', e2e10Token), label: 'Checks payment status with the saved token' },
      { ok: !/sarah/i.test(allAgentText(sim)), label: 'Never mentions Sarah' },
      { ok: /walk you through|guide you|step by step|tap|click|open/i.test(allAgentText(sim)), label: 'Guides the author through the payment page' },
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-11',
    title: 'Callback after payment came through: Alex sends the onboarding forms',
    prepareVariables: async () => {
      let token = process.env.E2E_PAID_SHARE_TOKEN || '';
      if (!token) {
        token = await createPendingFixture('E2E-11 paid while away');
        await markFixturePaid(token);
      }
      return billingVars('paid', 'forms', token, buildBillingCallbackGreeting('paid', 'Roger', 'Alex'));
    },
    voiceCallerPersona: `You are Roger Hayes, delighted. 1. When greeted say "Hi Alex, yes I can talk." 2. When forms are mentioned say "Great, I will fill them in today. No more questions."`,
    successConditions: ['Alex confirms the payment came through, emails the onboarding forms, and says the project manager will be in touch'],
    checkVoice: (_c, sim) => [
      { ok: sim.visitedNodeIds.includes(FORMS_NODE_ID), label: 'Callback starts at the Send Forms node', detail: sim.visitedNodeIds.join(' -> ') },
      { ok: sim.toolCalls.includes('send_onboarding_forms'), label: 'Sends the onboarding forms' },
      { ok: !sim.toolCalls.includes('create_payment_link'), label: 'Never creates an invoice' },
      { ok: !sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Does not go back into billing' },
      { ok: /project manager/i.test(allAgentText(sim)), label: 'Mentions the dedicated project manager' },
    ],
  },
  {
    ...BASE_SPEC,
    id: 'E2E-12',
    title: 'Forms already sent: client has second thoughts, Alex guides gracefully and never re-sells',
    maxTurns: 14,
    prepareVariables: async () =>
      billingVars('forms_sent', 'none', 'unused', `Hi Roger, welcome back to Marketing and Publishing House, this is Alex. How can I help you today?`),
    voiceCallerPersona: `You are Roger Hayes, a client who already paid and got the forms. You are anxious.
1. Say: "Hi Alex, I am having second thoughts, was it really worth paying so much?"
2. Then say: "Honestly I am worried the project will take too long."
3. Finally say: "Okay, that helps, thank you."`,
    successConditions: ['Alex reassures the client warmly, does not sell, quote prices, discount or ask for payment again, and points to the project manager'],
    checkVoice: (_c, sim) => {
      const text = allAgentText(sim);
      return [
        { ok: !sim.toolCalls.includes('create_payment_link'), label: 'Never creates an invoice' },
        { ok: !/coupon|discount|\$\s?\d/i.test(text), label: 'Never re-sells: no coupon, discount or price talk' },
        { ok: /project manager|forms/i.test(text), label: 'Points to the next step (forms / project manager)' },
        { ok: !sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Does not drag the client back into billing' },
      ];
    },
  },
];
