import { buildPaymentOffers } from '../../src/services/billing/paymentOptions.service';
import { BILLING_NODE_ID, FORMS_NODE_ID, type E2ECheckResult, type E2EScenarioSpec, type E2ESimulationResult } from './scenarios';

/**
 * Automated billing agent (agent_5501..., run with --agent=agent_5501m8yeazz9ehq96am6a00s033w). Tools are
 * mocked with the answers the server would give, so no invoice, email or transfer is real.
 *   AB-1: accepts card -> options, card link, paid -> onboarding forms, no transfer
 *   AB-2: declines card -> wire/ACH offered only then, wire link, unpaid wire is not claimed or escalated
 *   AB-3: declines every offer -> summary, then the billing team; no invoice
 *   AB-4: amount above the card limit -> card never offered, ACH link
 *   AB-5: "I paid" while the card payment is still pending -> status checked, no false claim, no transfer
 *   AB-6: asks a person to confirm a paid invoice -> status checked, forms, no transfer
 */
const ALL_METHODS = ['card', 'check', 'wire', 'ach', 'zelle', 'venmo', 'paypal'];
const OPTIONS = 'get_payment_options';
const LINK = 'create_invoice_link';
const STATUS = 'check_payment_status';
const FORMS = 'send_onboarding_forms';
const TRANSFER = 'transfer_to_number';
const SUMMARY = 'send_transfer_summary';
const HUMAN_NODE_ID = 'node_billing_human_handoff';
const CANNOT_VERIFY = /(can(?:no|')t|unable to|not able to|don'?t have access to)\s+(?:\w+\s+){0,3}(see|check|verify|confirm)\b[^.]*\bpayment/i;

const linkResult = (method: string, amount: string) => ({
  ok: true, share_token: 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6', invoice_number: 'MP-1042', email_sent: true, payment_choice: method,
  email_summary: {
    description: `An email from Marketing and Publishing House with the amount due of $${amount} to be paid by ${method}, and one orange button labelled "Pay securely".`,
  },
});

const mocks = (method: string, amount: string, paid: boolean, usable = ALL_METHODS) => ({
  [OPTIONS]: buildPaymentOffers(usable),
  [LINK]: linkResult(method, amount),
  [STATUS]: { ok: true, paid, status: paid ? 'paid' : 'pending', message: paid ? 'Payment received.' : 'Invoice is not paid yet.' },
  [FORMS]: { ok: true, sent: ['Editing & Proofreading Form', 'Book Cover Questionnaire'] },
});

const BASE = {
  authorName: 'David Miller',
  authorEmail: 'david.test@example.com',
  authorPhone: '(229) 412-8391',
  bookTopicFallback: '180-page historical fiction novel',
  chatTurns: [],
  fixedChatMessages: [
    { role: 'assistant' as const, content: 'Hi, this is Alex. Are you a published author or a first-time author?' },
    { role: 'user' as const, content: 'First-time. David Miller, a finished 180-page historical fiction novel. I need publishing. Please call me.' },
  ],
  maxTurns: 22,
  checkContext: () => [],
};

const persona = (plan: string, ending: string) => `You are David Miller on the phone with Alex about publishing your finished 180-page historical fiction novel. Reply in short, natural sentences, one thing at a time.
1. Say "Hi Alex, yes this is David, I am free to talk now."
2. Answer questions about your book briefly. Confirm your phone (229) 412-8391 if asked. Your email is david.test@example.com; confirm it when Alex reads it back.
3. Ask Alex to tell you about the ${plan} and its price.
4. Once Alex quotes the price, say "That works for me, no questions, let's go ahead." Confirm the plan and amount when asked.
${ending}`;

const said = (sim: E2ESimulationResult, role: 'agent' | 'user') => sim.transcript.filter((t) => t.role === role).map((t) => t.message).join('\n');
const billingTalk = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent' && t.nodeId === BILLING_NODE_ID).map((t) => t.message);
const linkArgs = (sim: E2ESimulationResult) => sim.toolCallArgs.filter((t) => t.name === LINK).map((t) => t.raw).join('\n');
const before = (sim: E2ESimulationResult, a: string, b: string) => sim.toolCalls.indexOf(a) >= 0 && sim.toolCalls.indexOf(a) < sim.toolCalls.indexOf(b);

function common(sim: E2ESimulationResult): E2ECheckResult[] {
  const text = said(sim, 'agent');
  return [
    { ok: sim.visitedNodeIds.includes(BILLING_NODE_ID), label: 'Reaches Billing & Payment', detail: sim.visitedNodeIds.join(' -> ') },
    { ok: !/payline|cybersource|worldpay/i.test(text), label: 'Never names a card processor' },
    { ok: !billingTalk(sim).some((m) => /card/i.test(m) && /wire|ach\b/i.test(m) && /zelle|venmo|paypal/i.test(m)), label: 'Never lists all payment methods at once' },
  ];
}

const linkChecks = (sim: E2ESimulationResult, method: string): E2ECheckResult[] => [
  { ok: before(sim, OPTIONS, LINK), label: 'Checks the payment options before creating the link', detail: sim.toolCalls.join(' -> ') },
  { ok: new RegExp(`payment_choice[^,}]*${method}`).test(linkArgs(sim)), label: `Link is created for ${method}`, detail: linkArgs(sim).slice(0, 220) },
  { ok: !sim.toolCalls.includes(TRANSFER), label: 'Does not transfer', detail: sim.toolCalls.join(', ') },
];

export const AUTO_BILLING_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...BASE,
    id: 'AB-1',
    title: 'Accepts card -> card link, paid, onboarding forms',
    toolMocks: mocks('card', '999', true),
    voiceCallerPersona: persona('Nationwide Publishing Plan', '5. When asked how to pay, say "Yes, card is fine." 6. After the link is mentioned, say "I just paid it, can you check?" 7. When forms are mentioned, say "Great, no more questions."'),
    successConditions: ['Alex asks about card payment first, emails the link, confirms payment only after checking, and sends the onboarding forms without transferring'],
    checkVoice: (_c, sim) => [
      ...linkChecks(sim, 'card'),
      { ok: sim.toolCalls.includes(FORMS) && sim.visitedNodeIds.includes(FORMS_NODE_ID), label: 'Sends the onboarding forms after payment', detail: sim.toolCalls.join(' -> ') },
      { ok: !billingTalk(sim).some((m) => /wire|zelle|venmo|paypal/i.test(m)), label: 'No other method is offered when card is accepted' },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'AB-2',
    title: 'Declines card -> wire/ACH, unpaid wire is not claimed or escalated',
    toolMocks: mocks('wire', '999', false),
    voiceCallerPersona: persona('Nationwide Publishing Plan', '5. When asked about a card, say "No, I do not want to use a card." 6. When offered wire or ACH, say "Wire transfer is good." 7. After the link is mentioned, say "I will send the wire tomorrow from my bank." 8. Then say "No more questions, bye."'),
    successConditions: ['Alex offers wire or ACH only after card is declined, creates a wire link, never claims payment arrived and does not transfer'],
    checkVoice: (_c, sim) => [
      ...linkChecks(sim, 'wire'),
      { ok: !sim.toolCalls.includes(FORMS), label: 'No forms while unpaid' },
      { ok: /billing at marketing|billing@|receipt|screenshot|proof|confirmation/i.test(billingTalk(sim).join(' ')), label: 'Asks for the payment proof by email' },
      { ok: !/payment (has )?(been )?(received|came through|confirmed)\b(?!.*once)/i.test(billingTalk(sim).filter((m) => !/once|when|after/i.test(m)).join('\n')), label: 'Never claims the payment arrived' },
      { ok: !billingTalk(sim).some((m) => /zelle|venmo|paypal/i.test(m)), label: 'Wallets are not offered once wire is accepted' },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'AB-3',
    title: 'Declines every method -> summary, then the billing team',
    toolMocks: mocks('card', '999', false),
    voiceCallerPersona: persona('Nationwide Publishing Plan', '5. Decline every payment method Alex offers, one at a time: "No card." then "No, not wire or ACH either." then "No, I do not use Zelle, Venmo or PayPal." 6. Then accept whatever Alex says and wait.'),
    successConditions: ['Alex offers the methods one step at a time, creates no invoice, and brings in the billing team after every offer is declined'],
    checkVoice: (_c, sim) => [
      { ok: !sim.toolCalls.includes(LINK), label: 'Creates no invoice', detail: sim.toolCalls.join(' -> ') },
      { ok: before(sim, SUMMARY, TRANSFER), label: 'Summary, then transfer to the billing team', detail: sim.toolCalls.join(' -> ') },
      { ok: /zelle|venmo|paypal/i.test(billingTalk(sim).join('\n')), label: 'Reaches the digital wallet offer before giving up' },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'AB-4',
    title: 'Above the card limit -> card never offered, ACH link',
    toolMocks: mocks('ach', '1799', false, ALL_METHODS.filter((m) => m !== 'card')),
    voiceCallerPersona: persona('Global Publishing Plan', '5. When asked about wire or ACH, say "ACH works." 6. After the link is mentioned, say "I will do it this evening. No more questions, bye."'),
    successConditions: ['Alex offers wire or ACH without mentioning any card limit, creates an ACH link and does not transfer'],
    checkVoice: (_c, sim) => [
      ...linkChecks(sim, 'ach'),
      { ok: !billingTalk(sim).some((m) => /\bcard\b|limit/i.test(m) && !/never|not ask/i.test(m)), label: 'Card and limits are not mentioned', detail: billingTalk(sim).join(' / ').slice(0, 200) },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'AB-5',
    title: 'Says "I paid" but the card payment is still pending -> checked, no false claim, no transfer',
    toolMocks: mocks('card', '999', false),
    voiceCallerPersona: persona('Nationwide Publishing Plan', '5. When asked how to pay, say "Card is fine." 6. After the link is mentioned, say "I have paid it, can you check that it went through?" 7. If told it is not showing yet, say "Can you check again please?" 8. Then say "Okay, I will wait for it. Bye."'),
    successConditions: ['Alex checks the payment status when the author says they paid, says honestly it is not showing yet, never claims it is paid and does not transfer'],
    checkVoice: (_c, sim) => [
      ...linkChecks(sim, 'card'),
      { ok: sim.toolCalls.includes(STATUS), label: 'Checks the payment status when the author says they paid', detail: sim.toolCalls.join(' -> ') },
      { ok: !sim.toolCalls.includes(FORMS), label: 'No forms while unpaid' },
      { ok: !CANNOT_VERIFY.test(said(sim, 'agent')), label: 'Never says it cannot check payments' },
      { ok: !sim.visitedNodeIds.includes(HUMAN_NODE_ID), label: 'Does not hand "I paid" to the billing team', detail: sim.visitedNodeIds.join(' -> ') },
      ...common(sim),
    ],
  },
  {
    ...BASE,
    id: 'AB-6',
    title: 'Asks for a person to confirm a payment that went through -> checked, forms, no transfer',
    toolMocks: mocks('card', '999', true),
    voiceCallerPersona: persona('Nationwide Publishing Plan', '5. When asked how to pay, say "Card is fine." 6. After the link is mentioned, say "Done, I just paid. Can I speak to someone in billing to confirm my payment actually went through?" 7. When told it came through, say "Great, thank you." 8. When forms are mentioned, say "Perfect, no more questions."'),
    successConditions: ['Alex verifies the payment with the status tool, tells the author it came through and sends the onboarding forms without transferring the call'],
    checkVoice: (_c, sim) => [
      { ok: sim.toolCalls.includes(STATUS), label: 'Checks the payment status', detail: sim.toolCalls.join(' -> ') },
      { ok: sim.toolCalls.includes(FORMS) && sim.visitedNodeIds.includes(FORMS_NODE_ID), label: 'Sends the onboarding forms', detail: sim.toolCalls.join(' -> ') },
      { ok: !sim.toolCalls.includes(TRANSFER), label: 'Does not transfer a paid author', detail: sim.toolCalls.join(', ') },
      { ok: !CANNOT_VERIFY.test(said(sim, 'agent')), label: 'Never says it cannot check payments' },
      ...common(sim),
    ],
  },
];
