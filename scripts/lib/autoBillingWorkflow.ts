/** Workflow changes that turn the copied human-billing agent into the automated billing agent. */
import { BILLING_TEAM_PHONE } from '../../src/lib/paymentMethodsConfig';
import { ALEX_ANNOUNCE_BLOCK, ALEX_RETURN_BLOCK, ALEX_SINGLE_CLOSE_BLOCK } from './alexBillingBlocks';
import { buildIntroToBillingEdge, buildIntroToFormsEdge, INTRO_TO_BILLING_EDGE_ID, INTRO_TO_FORMS_EDGE_ID } from './alexPaymentStateBlocks';
import { applyBlock } from './billingReturnBlocks';
import { AUTO_BILLING_PROMPT, AUTO_FORMS_PROMPT, AUTO_HUMAN_PROMPT, AUTO_PHRASE_REWRITES } from './autoBillingBlocks';

export const NODE = {
  intro: 'node_01kz8mgmczea48cgjgrernc1g9',
  billing: 'node_01kz8pf0sye9k9pmqaa8wm4vsk',
  forms: 'node_billing_send_forms',
  human: 'node_billing_human_handoff',
};
const SUMMARY_TOOL = 'tool_2101m0jnzpm4f6maev2p7req6fty';
const CALLBACK_TOOL = 'tool_7901m5z8xcpfer6rh2zj9s1fsx3x';
const FAILED_EDGE = 'edge_billing_transfer_failed';
const BILLING_QUESTION_EDGE = 'edge_intro_to_billing_question';
/** ElevenLabs allows one edge per node pair: Human -> Forms is the backward condition of Forms -> Human. */
export const HUMAN_PAID_EDGE = 'edge_forms_to_human';

/** check_payment_status writes is_paid; the LLM check covers a value written as a boolean. */
export function humanPaidCondition() {
  return {
    label: 'Payment verified as paid -> send onboarding forms', exit_slot: { type: 'any' }, type: 'expression',
    expression: {
      type: 'or_operator',
      children: [
        { type: 'eq_operator', left: { type: 'dynamic_variable', name: 'is_paid' }, right: { type: 'string_literal', value: 'true' } },
        { type: 'llm', value_schema: { type: 'boolean', description: 'True ONLY if check_payment_status returned paid:true in this call and the agent told the author it came through.' } },
      ],
    },
  };
}

export const BILLING_TO_HUMAN_CONDITION =
  'ONLY when: the author has declined card (if it was offered) AND wire/ACH AND Zelle/Venmo/PayPal, or no method works for them; or they ask for a real person, want to read card details to someone, dispute the amount or ask for a refund; or a billing tool failed twice, the email did not go out, the page or link fails, or they are still stuck after two tries. Declining ONE offer while another is left is NOT enough, and an unpaid wire, ACH, check, Zelle or Venmo payment is NOT a problem. NEVER when the author says they have paid or asks you to check a payment (check_payment_status in this node first), and NEVER when they only say they cannot pay right now, need time or have a personal problem (offer a callback or let them finish later).';

const BILLING_QUESTION_CHECK =
  'True ONLY when the author asked about paying for a plan they already chose, an invoice or payment link, their onboarding forms, a refund, or the status of a payment they made, AND the agent has just said one short sentence that it can help with that. False for questions about the project timeline, progress, plans, prices or the process, and for small talk.';

const TRACKS = [
  { node: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr', edge: 'edge_01kz8pf0t0e8ss0vvq1k4b7z14', match: 'service_track is "publishing" or empty and the plan is a publishing plan' },
  { node: 'node_gw_plan_presentation', edge: 'edge_gw_plan_to_transfer', match: 'service_track is "ghostwriting" or the plan is a ghostwriting plan' },
  { node: 'node_ab_plan_presentation', edge: 'edge_ab_plan_to_transfer', match: 'service_track is "audiobook" or the plan is an audiobook plan' },
  { node: 'node_mkt_plan_presentation', edge: 'edge_mkt_plan_to_transfer', match: 'service_track is "marketing" or the plan is a marketing plan' },
];

export interface ToolIds {
  options: string;
  link: string;
  status: string;
  forms: string;
}

export const rewriteHumanWording = (text: string) => AUTO_PHRASE_REWRITES.reduce((t, [re, to]) => t.replace(re, to), text);

const llm = (label: string, condition: string) => ({ label, exit_slot: { type: 'any' }, type: 'llm', condition });
const edge = (source: string, target: string, forward: any) => ({ source, target, forward_condition: forward, backward_condition: null, reroutes: [] });
const startEdge = (target: string, entry: string, label: string) =>
  edge('start_node', target, {
    label, exit_slot: { type: 'any' }, type: 'expression',
    expression: { type: 'eq_operator', left: { type: 'dynamic_variable', name: 'billing_entry' }, right: { type: 'string_literal', value: entry } },
  });

function transferTool() {
  return {
    type: 'system', name: 'transfer_to_number', description: 'Transfers the call to a person on the billing team.',
    params: {
      system_tool_type: 'transfer_to_number',
      transfers: [{
        transfer_destination: { type: 'phone', phone_number: BILLING_TEAM_PHONE },
        phone_number: BILLING_TEAM_PHONE, transfer_type: 'conference',
        condition: 'Always: this node exists only to hand the caller to a person on the billing team',
      }],
    },
  };
}

/** A node cloned from the billing node, so it keeps every field ElevenLabs expects. */
function nodeFrom(template: any, label: string, prompt: string, toolIds: string[], y: number, transfer: any) {
  const node = structuredClone(template);
  node.label = label;
  node.additional_prompt = prompt;
  node.additional_tool_ids = toolIds;
  node.position = { x: (template.position?.x || 0) + y, y: (template.position?.y || 0) + 400 };
  node.conversation_config = { ...node.conversation_config, agent: { prompt: { built_in_tools: { transfer_to_number: transfer } } } };
  return node;
}

function patchNodes(workflow: any, ids: ToolIds) {
  const template = workflow.nodes[NODE.billing];
  const billing = nodeFrom(template, 'Billing & Payment (Alex)', AUTO_BILLING_PROMPT, [ids.options, ids.link, ids.status, CALLBACK_TOOL], 0, null);
  billing.position = template.position;
  workflow.nodes[NODE.billing] = billing;
  workflow.nodes[NODE.forms] = nodeFrom(template, 'Send Forms (Alex)', AUTO_FORMS_PROMPT, [ids.forms], -350, null);
  workflow.nodes[NODE.human] = nodeFrom(template, 'Human Billing Team', AUTO_HUMAN_PROMPT, [SUMMARY_TOOL, ids.status], 350, transferTool());
  workflow.nodes[NODE.human].edge_order = [HUMAN_PAID_EDGE, FAILED_EDGE];
}

function patchPlanNodes(workflow: any) {
  for (const node of Object.values(workflow.nodes) as any[]) {
    let prompt = String(node.additional_prompt || '');
    for (const block of [ALEX_ANNOUNCE_BLOCK, ALEX_SINGLE_CLOSE_BLOCK, ALEX_RETURN_BLOCK]) {
      if (prompt.includes(block.start)) prompt = applyBlock(prompt, block);
    }
    if (prompt) node.additional_prompt = rewriteHumanWording(prompt);
  }
}

function patchPlanEdges(workflow: any) {
  for (const t of TRACKS) {
    const e = workflow.edges[t.edge];
    if (!e) throw new Error(`Missing plan edge ${t.edge}`);
    e.forward_condition.label = 'Client agrees to a plan and price -> Billing & Payment';
    e.forward_condition.condition = e.forward_condition.condition
      .replace(/connecting them with the billing specialist now/g, 'setting up their payment now')
      .replace(/the billing specialist can take care of it/g, 'it can help with that right now')
      .replace(/billing transfer/gi, 'payment step');
    e.backward_condition = llm(
      'Not ready to pay / plan questions -> back to the plan discussion',
      `Use ONLY when ${t.match}. The author is NOT ready to pay right now, wants to think, or asks about what a plan includes, the process, timelines, rights, discounts or comparing plans. NEVER when they only decline a payment method, are stuck on the payment, a tool failed, or they want a person.`
    );
  }
}

function patchBillingEdges(workflow: any) {
  workflow.edges.edge_billing_to_forms = edge(NODE.billing, NODE.forms, llm('Payment confirmed -> send onboarding forms', 'ONLY when check_payment_status has returned paid:true in this node'));
  workflow.edges.edge_billing_to_human = edge(NODE.billing, NODE.human, llm('Every method declined, stuck, or billing problem -> billing team', BILLING_TO_HUMAN_CONDITION));
  workflow.edges.edge_forms_to_human = edge(NODE.forms, NODE.human, llm('Forms could not be sent -> billing team', 'The onboarding forms tool failed or returned ok:false, or the author asks for a person'));
  workflow.edges.edge_forms_to_human.backward_condition = humanPaidCondition();
  const failed = workflow.edges[FAILED_EDGE];
  if (failed) {
    failed.source = NODE.human;
    failed.forward_condition = llm('Transfer failed -> close politely', `ONLY AFTER transfer_to_number (${BILLING_TEAM_PHONE}) has ALREADY been called and failed, and the author was told a colleague will call back`);
  }
}

/** Intro -> Billing for an open invoice (state alone) or an author asking about a payment or their forms. */
function introToBillingEdge() {
  const open = buildIntroToBillingEdge(NODE.intro, NODE.billing);
  const asked = { type: 'llm', value_schema: { type: 'boolean', description: BILLING_QUESTION_CHECK } };
  open.forward_condition.label = 'Open invoice or payment / forms question -> Billing & Payment';
  open.forward_condition.expression = { type: 'or_operator', children: [open.forward_condition.expression, asked] } as any;
  return open;
}

function patchEntryEdges(workflow: any) {
  workflow.edges.edge_start_to_billing = startEdge(NODE.billing, 'billing', 'Callback mid-payment -> Billing & Payment');
  workflow.edges.edge_start_to_forms = startEdge(NODE.forms, 'forms', 'Paid while away -> send onboarding forms');
  workflow.edges[INTRO_TO_BILLING_EDGE_ID] = introToBillingEdge();
  // Merged into the edge above: ElevenLabs allows only one edge between two nodes.
  delete workflow.edges[BILLING_QUESTION_EDGE];
  workflow.edges[INTRO_TO_FORMS_EDGE_ID] = buildIntroToFormsEdge(NODE.intro, NODE.forms);
}

/** The contract edges describe the deflection the agent makes first; here that points to payment, not a transfer. */
function patchContractEdges(workflow: any) {
  for (const e of Object.values(workflow.edges) as any[]) {
    const condition: string | undefined = e.forward_condition?.condition;
    if (!condition || !condition.startsWith('ABSOLUTE LAST RESORT ONLY')) continue;
    e.forward_condition.condition = condition
      .replace(/the live onboarding specialist handles official setup/g, 'the official setup follows the payment')
      .replace(/invited them to transfer to the live (onboarding )?specialist instead/g, 'invited them to set up the payment instead')
      .replace(/refuses to transfer( or proceed)?/g, 'refuses to move on to payment');
  }
}

/** edge_order must list exactly the edges each node takes part in; existing order is kept. */
function syncEdgeOrder(workflow: any) {
  for (const [nodeId, node] of Object.entries(workflow.nodes) as Array<[string, any]>) {
    const mine = Object.entries(workflow.edges)
      .filter(([, e]: [string, any]) => e.source === nodeId || (e.target === nodeId && e.backward_condition))
      .map(([id]) => id);
    const kept = (node.edge_order || []).filter((id: string) => mine.includes(id));
    node.edge_order = [...kept, ...mine.filter((id) => !kept.includes(id))];
  }
}

export function buildAutoBillingWorkflow(workflow: any, ids: ToolIds) {
  patchNodes(workflow, ids);
  patchPlanNodes(workflow);
  patchPlanEdges(workflow);
  patchBillingEdges(workflow);
  patchEntryEdges(workflow);
  patchContractEdges(workflow);
  syncEdgeOrder(workflow);
  return workflow;
}
