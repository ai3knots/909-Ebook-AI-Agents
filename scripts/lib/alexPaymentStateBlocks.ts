/**
 * Payment awareness for the Alex billing agent on NORMAL calls (inbound, follow-ups): the billing record is
 * reference context in the base prompt, plus two edges out of Intro gated on billing_state, so neither can
 * fire for an author with nothing to pay: open invoice -> Billing (state alone), paid -> Send Forms
 * (state AND an LLM check that Alex announced the forms).
 */
import type { PromptBlock } from './billingReturnBlocks';

export const PAYMENT_STATE_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:PAYMENT_STATE -->',
  end: '<!-- END:PAYMENT_STATE -->',
  body: `# PAYMENT STATE (reference, MANDATORY)
Billing record for this author: plan "{{billing_plan}}", amount {{billing_amount}} dollars, status {{billing_state}}, invoice {{billing_invoice_number}}.
Note: {{billing_note}}
This is background for you. Never read out the invoice number or any token unless the author asks for the invoice number.
- status "none": no payment has been started. Ignore this section completely and never bring up payment.
- status "pending": the author already chose this plan and was emailed a payment link that is not paid yet. Do NOT restart discovery or the sales pitch, never quote a different price, and never create a second invoice. The open payment is checked and mentioned ONCE in the Billing & Payment step right after the greeting. If the author already said later or changed the subject, follow them warmly, answer questions about their plan normally, and never bring the payment up again unless they do. If they come back to it ("let's pay now"), say ONE short sentence such as "Perfect, let's get that done now." and the workflow takes you to the payment.
- status "paid": the payment came through but the onboarding forms are not sent yet. Early in the call tell them warmly, for example: "Great news, your payment for the {{billing_plan}} came through, thank you! Let me email your onboarding forms now." and the workflow takes you to the forms.
- status "forms_sent": the author is a PAYING CLIENT and already has the onboarding forms. Never sell, quote prices, discount or ask for payment again. Treat every concern, doubt or delay with warmth: acknowledge it, reassure them their project is in motion, answer simply, and guide them to the next step (fill in the onboarding forms; their dedicated project manager will be in touch once they are submitted). Never argue and never be pushy. Never promise a refund or a change of scope yourself.`,
};

const llmCheck = (description: string) => ({ type: 'llm', value_schema: { type: 'boolean', description } });
const stateIs = (value: string) => ({
  type: 'eq_operator',
  left: { type: 'dynamic_variable', name: 'billing_state' },
  right: { type: 'string_literal', value },
});

function gatedEdge(source: string, target: string, label: string, state: string, check: string) {
  return {
    source,
    target,
    forward_condition: {
      label,
      exit_slot: { type: 'any' },
      type: 'expression',
      expression: { type: 'and_operator', children: [stateIs(state), llmCheck(check)] },
    },
    backward_condition: null,
    reroutes: [],
  };
}

export const INTRO_TO_BILLING_EDGE_ID = 'edge_intro_to_billing_open_invoice';
export const INTRO_TO_FORMS_EDGE_ID = 'edge_intro_to_forms_paid';

/**
 * Open invoice -> Billing on the author's first reply, decided by billing_state alone. An LLM gate here fired
 * on unrelated first lines in simulation (E2E-14/15) and missed a real yes once Intro had routed elsewhere
 * (E2E-13), so Billing itself checks the status, mentions the payment once and hands "later" back to the plan.
 */
export function buildIntroToBillingEdge(introId: string, billingId: string) {
  return {
    source: introId,
    target: billingId,
    forward_condition: {
      label: 'Open invoice -> Billing & Payment (check status, mention once)',
      exit_slot: { type: 'any' },
      type: 'expression',
      expression: stateIs('pending'),
    },
    backward_condition: null,
    reroutes: [],
  };
}

export function buildIntroToFormsEdge(introId: string, formsId: string) {
  return gatedEdge(
    introId,
    formsId,
    'Paid, forms not sent -> Send Forms',
    'paid',
    'True ONLY if the agent has already told the author in this call that their payment came through AND that it will email their onboarding forms now, and the author did not object or ask to wait.'
  );
}

/** Appended to the four plan -> billing edges so a pending author can reach billing from a plan node too. */
export const OPEN_INVOICE_MARKER = 'EXCEPTION (open invoice):';
export const OPEN_INVOICE_CLAUSE = `\n${OPEN_INVOICE_MARKER} ALSO trigger, even if the four conditions above are not met, when the agent mentioned the author's open or unpaid payment (an invoice already emailed earlier) in this call AND the author has now clearly said they want to finish paying it now, AND the agent has just said a short sentence that they will take care of the payment now.`;
