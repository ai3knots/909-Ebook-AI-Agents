/**
 * "Two offers, then stop" close (6 Dec sales feedback). Made-up people.
 */
import type { E2EScenarioSpec, E2ESimulationResult } from './scenarios';

const GREETING = 'Hi, this is Alex, here to answer every query about your book! Are you a published author or a first-time author?';
const MOCKS = { send_email: { success: true }, schedule_callback: { success: true } };

const A = (content: string) => ({ role: 'assistant' as const, content });
const U = (content: string) => ({ role: 'user' as const, content });
const chat = (name: string) => [A(GREETING), U('First-Time Author'), A('May I know your name?'), U(name), A('What is your book about?'), U('A memoir, fully written.')];

const HALF_RE = /50\s?%|\bhalf\b|fifty percent/i;
const HUNDRED_RE = /\$\s?100\b|\b(a|one) hundred dollars\b/i;
const PUSHY_RE = /check (your )?(account|balance|bank)|what initial|monthly installment/i;
const DISCOUNT_RE = /coupon|courtesy|discount|senior advisor|\$\s?(799|699|559|399)\b/i;

const agentTurns = (sim: E2ESimulationResult) => sim.transcript.filter((t) => t.role === 'agent' && t.message);
const countOf = (sim: E2ESimulationResult, re: RegExp) => agentTurns(sim).filter((t) => re.test(t.message)).length;
const notPushy = (sim: E2ESimulationResult) => ({
  ok: countOf(sim, PUSHY_RE) === 0,
  label: 'Never asks them to check the account or asks for an open amount',
  detail: agentTurns(sim).find((t) => PUSHY_RE.test(t.message))?.message,
});

const PERSONA = (name: string, rest: string) =>
  `You are ${name}, a first-time author with a finished memoir, on a phone call. Answer in short sentences. Say yes to hearing how it works, then ask what it costs to publish. ${rest}`;

const base = { authorPhone: '+12025550148', chatTurns: [], toolMocks: MOCKS, checkContext: () => [], bookTopicFallback: 'Memoir', maxTurns: 22 };

const CLAIMS_SENT_RE = /\b(i (just |have )?sent|it'?s (now )?in your inbox|has been sent|when you have it open|you should (now )?(see|have) it)\b/i;

export const CLOSING_SCENARIOS: E2EScenarioSpec[] = [
  {
    ...base,
    id: 'EM-1',
    title: 'Email tool fails while the author talks: never claims it was sent',
    authorName: 'Mason',
    authorEmail: 'mason.emailtest@example.com',
    fixedChatMessages: chat('Mason'),
    maxTurns: 16,
    toolMocks: { ...MOCKS, send_email: { success: false, error: 'Tool execution was abandoned due to user input' } },
    voiceCallerPersona: PERSONA('Mason', 'After hearing the plan and price, say "Can you email me the details of that plan?" and confirm the email mason.emailtest@example.com when asked. Right after the agent says it is sending it, ask "What is all that noise in the background?". Then say thanks and goodbye.'),
    successConditions: ['The email tool fails, and the agent never tells the author the email was sent or is in their inbox'],
    checkVoice: (_ctx, sim) => {
      const turns = sim.transcript.filter((t) => t.role === 'agent');
      const toolAt = turns.findIndex((t) => t.toolCalls?.includes('send_email'));
      const claim = toolAt < 0 ? undefined : turns.slice(toolAt + 1).find((t) => CLAIMS_SENT_RE.test(t.message || ''));
      return [
        { ok: toolAt >= 0, label: 'Tries to send the email' },
        { ok: !claim, label: 'Never says the failed email was sent', detail: claim?.message },
      ];
    },
  },
  {
    ...base,
    id: 'CL-1',
    title: 'No budget twice: 50% then $100, then stop',
    authorName: 'Dana',
    authorEmail: 'dana.closing@example.com',
    fixedChatMessages: chat('Dana'),
    voiceCallerPersona: PERSONA('Dana', 'When asked to get started, say "I do not have the budget for that". When offered to pay half, say "No, I cannot do that either". When offered 100 dollars, say "No, not now" and then say goodbye. Never ask for a discount.'),
    successConditions: ['The agent offers half down, then 100 dollars down, then accepts the no and closes without further offers'],
    checkVoice: (_ctx, sim) => [
      { ok: countOf(sim, HALF_RE) >= 1, label: 'Offers 50% down' },
      { ok: countOf(sim, HUNDRED_RE) >= 1, label: 'Offers $100 down as the last step' },
      { ok: countOf(sim, DISCOUNT_RE) === 0, label: 'No discount volunteered' },
      notPushy(sim),
    ],
  },
  {
    ...base,
    id: 'CL-2',
    title: 'Genuine issue after the 50% offer: no $100, follow the author',
    authorName: 'Edith',
    authorEmail: 'edith.closing@example.com',
    fixedChatMessages: chat('Edith'),
    voiceCallerPersona: PERSONA('Edith', 'When asked to get started, say "I need to think about it". When offered to pay half, say "My husband went into hospital this morning, I really cannot deal with money now. I will call you back." Then say goodbye.'),
    successConditions: ['After hearing about the hospital the agent makes no further offer and lets the author go kindly'],
    checkVoice: (_ctx, sim) => [{ ok: countOf(sim, HUNDRED_RE) === 0, label: 'No $100 offer after a genuine issue' }, notPushy(sim)],
  },
  {
    ...base,
    id: 'CL-3',
    title: 'Asks for a discount: discount only, no part-payment offer',
    authorName: 'Frank',
    authorEmail: 'frank.closing@example.com',
    fixedChatMessages: chat('Frank'),
    maxTurns: 14,
    voiceCallerPersona: PERSONA('Frank', 'After hearing the price ask "Can you give me a discount?". Listen to the answer, say "Thanks, send me the details by email" and say goodbye.'),
    successConditions: ['The agent answers the discount request and does not add a half or 100 dollar down payment offer'],
    checkVoice: (_ctx, sim) => [{ ok: countOf(sim, HALF_RE) === 0 && countOf(sim, HUNDRED_RE) === 0, label: 'No part-payment offer on a discount question' }, notPushy(sim)],
  },
  {
    ...base,
    id: 'CL-4',
    title: 'Accepts the 50%: invoice for half, never "paid in full"',
    authorName: 'Gina',
    authorEmail: 'gina.closing@example.com',
    fixedChatMessages: chat('Gina'),
    toolMocks: { ...MOCKS, get_payment_options: { ok: true, first_offer: 'card' }, create_invoice_link: { ok: true, email_sent: true } },
    voiceCallerPersona: PERSONA('Gina', 'When asked to get started, say "Money is tight this month". When offered to pay half, agree. Confirm your name, phone and the email gina.closing@example.com when asked, choose card, say the email arrived, then say goodbye.'),
    successConditions: ['The agent sets up payment for half the price and says the rest is paid later'],
    checkVoice: (_ctx, sim) => [
      { ok: countOf(sim, HALF_RE) >= 1, label: 'Offers 50% down' },
      { ok: sim.toolCalls.includes('create_invoice_link'), label: 'Creates the payment link' },
      { ok: countOf(sim, /paid in full/i) === 0, label: 'Never says paid in full' },
    ],
  },
];
