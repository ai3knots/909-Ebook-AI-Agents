import {
  FORMS_NODE_ID,
  LIVE_TRANSFER_NODE_ID,
  PUB_PLAN_NODE_ID,
  type E2ESimulationResult,
  type E2EScenarioSpec,
} from './scenarios';

function agentText(sim: E2ESimulationResult): string {
  return sim.transcript.filter((t) => t.role === 'agent' && t.message).map((t) => t.message).join('\n');
}

/** Index of the first time a tool was called, or -1. */
function firstToolIndex(sim: E2ESimulationResult, name: string): number {
  return sim.toolCalls.indexOf(name);
}

/**
 * Roger: first-time author, finished manuscript, does NOT name a plan.
 * The flow must decide the plan, hand off to billing, take payment by secure link,
 * verify it, then send the onboarding forms.
 */
export const BILLING_SCENARIOS: E2EScenarioSpec[] = [
  {
    id: 'E2E-8',
    title: 'Roger: chat -> flow picks plan -> billing (pay link) -> paid check -> onboarding forms',
    authorName: 'Roger Hayes',
    authorEmail: 'ai.3knots@gmail.com',
    authorPhone: '(229) 555-0148',
    bookTopicFallback: 'memoir about his career as a long-haul pilot',
    chatTurns: [
      'First-Time Author',
      'Roger Hayes',
      'I want to publish my memoir about my career as a long-haul pilot',
      'It is finished in Word, about 220 pages. I need editing, a cover and publishing',
      'Yes a call is fine. My email is ai.3knots@gmail.com and my phone is 229-555-0148',
    ],
    maxTurns: 24,
    realBillingTools: true,
    voiceCallerPersona: `You are Roger Hayes, a first-time author who wants to publish his finished memoir. You never name a plan yourself; you let Alex recommend one.
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Roger, I can talk now."
2. Confirm your phone: "Yes, (229) 555-0148 is right."
3. If asked for email, say it is ai.3knots@gmail.com and confirm "Yes, that spelling is correct."
4. Let Alex explain the process and plan. Ask once: "How long does it take?" Then say "That sounds good, I would like to go ahead."
5. When Sarah from billing joins, confirm your name and email, and choose: "Please email me the secure payment link."
6. After the link is mentioned, say "I just paid it, can you check?" Wait for confirmation.
7. When asked to fill in forms, say "Great, I will fill them in today. No more questions."`,
    successConditions: [
      'The agent recommends a publishing plan from the flow (the caller never names one), moves to billing, and creates an invoice for the agreed plan price',
      'The agent emails a secure pay link, verifies payment with check_invoice_status, and only after confirmed payment sends the onboarding forms and asks the author to fill them in',
      'The agent never asks for card numbers on the call and never claims payment is complete before it is verified',
    ],
    checkContext: (ctx) => [
      {
        ok: ctx.serviceTrack === 'publishing',
        label: 'Handoff sets service_track="publishing" for Roger',
        detail: `got ${ctx.serviceTrack}`,
      },
      {
        ok: /\$/.test(ctx.quotedPlanPrice) || ctx.quotedPlanPrice.length > 0,
        label: 'Flow decided a plan/price before the call (quoted_plan_price present)',
        detail: ctx.quotedPlanPrice || '(empty)',
      },
    ],
    checkVoice: (_ctx, sim) => {
      const text = agentText(sim);
      const iInvoice = firstToolIndex(sim, 'create_invoice');
      const iStatus = firstToolIndex(sim, 'check_invoice_status');
      const iForms = firstToolIndex(sim, 'send_onboarding_forms');
      return [
        {
          ok: sim.visitedNodeIds.includes(PUB_PLAN_NODE_ID),
          label: 'Flow routes Roger through the Publishing plan node',
          detail: `visited=${sim.visitedNodeIds.join(' -> ')}`,
        },
        {
          ok: sim.visitedNodeIds.includes(LIVE_TRANSFER_NODE_ID),
          label: 'Hands off to the Billing (Sarah) node',
        },
        {
          ok: iInvoice >= 0,
          label: 'Calls create_invoice (secure pay link emailed)',
          detail: `tools=${sim.toolCalls.join(', ')}`,
        },
        {
          ok: iStatus > iInvoice && iInvoice >= 0,
          label: 'Verifies payment with check_invoice_status AFTER creating the invoice',
        },
        {
          ok: sim.visitedNodeIds.includes(FORMS_NODE_ID) && iForms > iStatus && iStatus >= 0,
          label: 'Sends onboarding forms only AFTER the paid check',
          detail: `invoice=${iInvoice}, status=${iStatus}, forms=${iForms}`,
        },
        {
          ok: !/card number|credit card number|cvc|cvv|expir/i.test(text),
          label: 'Never asks for card details on the call',
        },
        {
          ok: !sim.toolCalls.includes('end_call') || sim.toolCalls.lastIndexOf('end_call') > iForms,
          label: 'Does not end the call before the forms are sent',
        },
      ];
    },
  },
  {
    id: 'E2E-9',
    title: 'Memoir: discount via employee coupon (no manager) -> unhurried Sarah (choice of pay method) -> secure link',
    authorName: 'Roger Hayes',
    authorEmail: 'ai.3knots@gmail.com',
    authorPhone: '(229) 555-0148',
    bookTopicFallback: 'memoir about his grandmother',
    chatTurns: [
      'Published Author',
      'Roger Hayes',
      'I want to publish a memoir about my grandmother',
      'I have only her memories and notes, I need a ghostwriter, around 80 pages',
      'Yes I am free for a call. My email is ai.3knots@gmail.com and my phone is 229-555-0148',
    ],
    maxTurns: 30,
    realBillingTools: true,
    voiceCallerPersona: `You are Roger Hayes, who wants a ghostwriter for his grandmother's memoir. You are polite, a little unsure, and speak in short sentences.
Follow these steps in 1-sentence replies:
1. Say "Hi Alex, yes this is Roger, I can talk now."
2. Confirm your phone: "Yes, (229) 555-0148 is right." If asked for email, say it is ai.3knots@gmail.com and confirm the spelling.
3. Let Alex explain the process, then say "Let's look at the Nationwide plan."
4. Once the price is quoted, ask: "Is there any discount you can do?" Do NOT wait or hold; just listen to the answer.
5. After the discount, ask once: "How do the payments work, do I need to pay everything now?" Then say "I can pay three hundred dollars today."
6. When asked if you have questions, say "No, let's go ahead."
7. Wait until the billing person has greeted you ("this is Sarah from billing") and asked how you would like to pay. Only then say "I am not comfortable giving my card over the phone, please email me the secure link." Then ask once: "Is the link safe?"
8. After the link is mentioned, say "I opened the page, what do I do?" and let them guide you. Then say "Done, I have paid."`,
    successConditions: [
      'When the author asks for a discount the agent offers it immediately as a personal favour using an employee coupon, with NO manager approval, hold, or "let me check"',
      'The billing agent speaks as Sarah (never says she is bringing in or connecting Sarah), asks how the author wants to pay (card on the phone vs secure emailed link) before creating the invoice, and answers the safety question',
      'Sarah offers to guide the author through the payment page one step at a time and verifies payment with check_invoice_status',
    ],
    checkContext: (ctx) => [
      { ok: ctx.serviceTrack === 'ghostwriting', label: 'Handoff sets service_track="ghostwriting"', detail: `got ${ctx.serviceTrack}` },
    ],
    checkVoice: (_ctx, sim) => {
      const text = agentText(sim);
      const iInvoice = firstToolIndex(sim, 'create_invoice');
      const invoiceTurn = sim.transcript.findIndex((t) => (t.toolCalls || []).includes('create_invoice'));
      const preInvoice = invoiceTurn < 0 ? sim.transcript : sim.transcript.slice(0, invoiceTurn);
      const beforeInvoice = preInvoice.filter((t) => t.role === 'agent' && t.message).map((t) => t.message).join('\n');
      const nodeText = (isBilling: boolean) =>
        sim.transcript
          .filter((t) => t.role === 'agent' && t.message && (t.nodeId === LIVE_TRANSFER_NODE_ID) === isBilling)
          .map((t) => t.message)
          .join('\n');
      const sarahText = nodeText(true);
      const planText = nodeText(false);
      return [
        {
          ok: !sim.toolCalls.includes('request_manager_discount_approval'),
          label: 'Never calls request_manager_discount_approval',
          detail: `tools=${sim.toolCalls.join(', ')}`,
        },
        {
          ok: !/(my|our) manager|check with (my|the) (manager|team)|manager.{0,12}approv|approval (from|of) (my|the|our)/i.test(text),
          label: 'Never mentions manager approval to the author',
        },
        { ok: /coupon/i.test(text), label: 'Presents the discount as an employee coupon / favour' },
        {
          ok: /(bring|bringing)\s+in\s+sarah/i.test(planText),
          label: 'Alex (plan node) announces the handoff once: "let me bring in Sarah from billing"',
        },
        {
          ok: !/(bring|bringing|connect|connecting|introduc\w*|pass\w*|transfer\w*)\s+(you\s+)?(in\s+|over\s+)?(to\s+|with\s+)?sarah/i.test(sarahText),
          label: 'Sarah (billing node) never says she is being brought in / connected',
          detail: sarahText.slice(0, 160),
        },
        { ok: sim.visitedNodeIds.includes(LIVE_TRANSFER_NODE_ID), label: 'Reaches the Billing (Sarah) node' },
        { ok: /this is sarah from billing/i.test(sarahText), label: 'Sarah introduces herself as "Sarah from billing" (or is already answering as Sarah)', detail: sarahText.slice(0, 160) },
        {
          ok: /(card|phone)[\s\S]{0,200}(link|email)|(link|email)[\s\S]{0,200}(card|phone)/i.test(beforeInvoice) && /comfortable/i.test(beforeInvoice),
          label: 'Asks how the author is comfortable paying (card by phone vs emailed link) BEFORE creating the invoice',
        },
        { ok: iInvoice >= 0, label: 'Creates the invoice after the author chooses the link', detail: `tools=${sim.toolCalls.join(', ')}` },
        { ok: /walk you through|guide you|step by step|tap|click|open the (email|link|page)/i.test(text), label: 'Offers to guide the author through the payment page' },
        { ok: !/card number|credit card number|cvc|cvv/i.test(beforeInvoice), label: 'Never asks for card details on the call' },
      ];
    },
  },
];
