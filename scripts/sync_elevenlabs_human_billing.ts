/**
 * HUMAN-billing agent (agent_9401..., "Alex- chat-to-Call(Human Billing)"): Alex sells and closes, then sends the
 * transfer summary email (send_transfer_summary, reused from the old live-chat agent) and transfers the call to the
 * human billing line. Billing then owns payment, invoices, forms and follow-ups.
 *  - "Billing (Sarah)" becomes "Billing Transfer (Human)": summary email + transfer_to_number, Alex's voice
 *  - removes the AI payment flow: Sarah tools, Send Forms node, Human Billing Handoff node, billing_entry start edges
 *  - plan nodes: handoff line / single close / return blocks for human billing; Sarah wording rewritten everywhere
 *  - Intro -> Billing Transfer for existing-payment questions; transfer failure -> Secure Commitment & Close
 *  - base prompt: payments-are-handled-by-billing rules
 * Touches ONLY agent_9401. Idempotent, backs up first. Usage: npx tsx scripts/sync_elevenlabs_human_billing.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import * as HB from './lib/humanBillingBlocks';

const AGENT_ID = 'agent_9401m8sa4jzdezjam3cter7zhd12';
const START = 'start_node';
const INTRO = 'node_01kz8mgmczea48cgjgrernc1g9';
const BILLING = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
const CLOSE = 'node_01kz8pyj1aeketq6755wwq2zkq';
const REMOVED_NODES = ['node_billing_send_forms', 'node_billing_human_handoff'];
const START_TO_INTRO = 'edge_01kz8mgmd1en49zyxhj2dgm18t';
const TRANSFER_FAILED_EDGE = 'edge_billing_transfer_failed';
const INTRO_TO_BILLING_EDGE = 'edge_intro_to_billing_question';
const SUMMARY_TOOL = 'tool_2101m0jnzpm4f6maev2p7req6fty'; // send_transfer_summary (shared with the old live-chat agent)
const TRACKS = [
  { node: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr', edge: 'edge_01kz8pf0t0e8ss0vvq1k4b7z14', track: 'publishing', label: 'Publishing', match: 'service_track is "publishing", or is empty/unknown and the plan is a normal publishing plan' },
  { node: 'node_gw_plan_presentation', edge: 'edge_gw_plan_to_transfer', track: 'ghostwriting', label: 'Ghostwriting', match: 'service_track is "ghostwriting" or the plan is a ghostwriting plan' },
  { node: 'node_ab_plan_presentation', edge: 'edge_ab_plan_to_transfer', track: 'audiobook', label: 'Audiobook', match: 'service_track is "audiobook" or the plan is an audiobook plan' },
  { node: 'node_mkt_plan_presentation', edge: 'edge_mkt_plan_to_transfer', track: 'marketing', label: 'Marketing', match: 'service_track is "marketing" or the plan is a marketing bundle' },
];
const DRY_RUN = process.argv.includes('--dry-run');
const NON_PUBLISHING = ['ghostwriting', 'audiobook', 'marketing'];

const trackVar = (op: 'eq_operator' | 'neq_operator', value: string) => ({
  type: op,
  left: { type: 'dynamic_variable', name: 'service_track' },
  right: { type: 'string_literal', value },
});

/** Publishing is the catch-all (empty or unknown track); the others match their own value. */
function trackChecks(track: string) {
  return track === 'publishing' ? NON_PUBLISHING.map((v) => trackVar('neq_operator', v)) : [trackVar('eq_operator', track)];
}

const rewriteSarah = (text: string) => HB.HB_SARAH_REWRITES.reduce((t, [re, to]) => t.replace(re, to), String(text));

function llmEdge(source: string, target: string, label: string, condition: string) {
  return { source, target, forward_condition: { label, exit_slot: { type: 'any' }, type: 'llm', condition }, backward_condition: null, reroutes: [] };
}

/** Billing node becomes the human transfer step; transfer config is taken from the old handoff node. */
function patchBillingNode(workflow: any) {
  const node = workflow.nodes[BILLING];
  const transferCfg = workflow.nodes.node_billing_human_handoff?.conversation_config?.agent?.prompt?.built_in_tools?.transfer_to_number
    || node.conversation_config.agent.prompt.built_in_tools?.transfer_to_number;
  if (!transferCfg) throw new Error('No transfer_to_number config found to move onto the billing node.');
  node.label = 'Billing Transfer (Human)';
  node.additional_prompt = HB.HB_BILLING_NODE_PROMPT;
  node.additional_tool_ids = [SUMMARY_TOOL];
  node.conversation_config.tts.voice_id = null; // Alex's own voice, never Sarah's
  node.conversation_config.agent.prompt.built_in_tools = { transfer_to_number: transferCfg };
}

function removeAiPaymentFlow(workflow: any) {
  for (const id of REMOVED_NODES) delete workflow.nodes[id];
  for (const [id, e] of Object.entries(workflow.edges) as Array<[string, any]>) {
    const touchesRemoved = REMOVED_NODES.includes(e.source) || REMOVED_NODES.includes(e.target);
    const billingEntry = e.source === START && e.target !== INTRO;
    if (touchesRemoved || billingEntry) delete workflow.edges[id];
  }
  workflow.nodes[START].edge_order = [START_TO_INTRO];
}

function patchEdges(workflow: any) {
  workflow.edges[TRANSFER_FAILED_EDGE] = llmEdge(BILLING, CLOSE, 'Transfer failed -> close politely', HB.HB_TRANSFER_FAILED_CONDITION);
  workflow.edges[INTRO_TO_BILLING_EDGE] = llmEdge(INTRO, BILLING, 'Existing payment / forms question -> Billing Transfer', HB.HB_INTRO_TO_BILLING_CONDITION);
  for (const t of TRACKS) {
    const fc = workflow.edges[t.edge].forward_condition;
    fc.label = `Client agrees to ${t.label} plan, price, or deposit -> Billing Transfer (Human)`;
    const withoutGate = String(fc.condition).startsWith(HB.HB_PRICE_GATE_MARKER)
      ? String(fc.condition).slice(String(fc.condition).indexOf('\n') + 1)
      : String(fc.condition);
    const base = rewriteSarah(withoutGate)
      .split(`\n${HB.HB_EXISTING_PAYMENT_MARKER}`)[0]
      .replace(/\(4\) The agent has ALREADY told the caller, in its most recent message, that it is [^(]*\(the announcement[^)]*\)\./, HB.HB_ANNOUNCE_CONDITION);
    fc.condition = HB.HB_PRICE_GATE + base + HB.HB_EXISTING_PAYMENT_CLAUSE;
    // The track is checked as a variable (an LLM-only check sent a publishing author to the ghostwriting node).
    workflow.edges[t.edge].backward_condition = {
      label: `Not ready / plan questions -> back to the plan discussion (${t.label})`,
      exit_slot: { type: 'any' },
      type: 'expression',
      expression: { type: 'and_operator', children: [...trackChecks(t.track), { type: 'llm', value_schema: { type: 'boolean', description: `True ONLY if: ${HB.HB_BACK_WHEN}` } }] },
    };
  }
  for (const e of Object.values(workflow.edges) as any[]) {
    for (const c of [e.forward_condition, e.backward_condition]) {
      if (c?.label) c.label = rewriteSarah(c.label);
      if (c?.condition) c.condition = rewriteSarah(c.condition);
    }
  }
  workflow.nodes[BILLING].edge_order = [TRANSFER_FAILED_EDGE, ...TRACKS.map((t) => t.edge)];
  const intro = workflow.nodes[INTRO];
  intro.edge_order = [INTRO_TO_BILLING_EDGE, ...(intro.edge_order || []).filter((id: string) => id !== INTRO_TO_BILLING_EDGE && workflow.edges[id])];
}

function patchPrompts(workflow: any, conversationConfig: any) {
  for (const t of TRACKS) {
    const node = workflow.nodes[t.node];
    let prompt = String(node.additional_prompt || '');
    for (const b of [HB.HB_ANNOUNCE_BLOCK, HB.HB_SINGLE_CLOSE_BLOCK, HB.HB_RETURN_BLOCK]) prompt = applyBlock(prompt, b);
    node.additional_prompt = prompt;
  }
  for (const [id, node] of Object.entries(workflow.nodes) as Array<[string, any]>) {
    if (id !== BILLING && node.additional_prompt) node.additional_prompt = rewriteSarah(node.additional_prompt);
  }
  const p = conversationConfig.agent.prompt;
  p.prompt = rewriteSarah(applyBlock(applyBlock(p.prompt, HB.HB_EMAIL_ONCE_BLOCK), HB.HB_PAYMENT_STATE_BLOCK));
  const ph = conversationConfig.agent.dynamic_variables.dynamic_variable_placeholders;
  if (!('billing_note' in ph)) ph.billing_note = 'No payment has been started with this author.';
}

/** Every remaining mention of the old persona or the AI payment tools, so nothing is left behind silently. */
function findLeftovers(workflow: any, conversationConfig: any): string[] {
  const out: string[] = [];
  const re = /.{0,50}(sarah|create_invoice|check_invoice_status|save_billing_state|send_onboarding_forms|Send Forms).{0,50}/i;
  const walk = (o: any, p: string) => {
    if (typeof o === 'string') {
      const m = o.match(re);
      if (m) out.push(`${p}: ${m[0].replace(/\n/g, ' ')}`);
    } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, `${p}.${k}`);
  };
  walk(workflow, 'workflow');
  walk(conversationConfig.agent.prompt.prompt, 'base_prompt');
  return out;
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'} | target agent ${AGENT_ID}`);
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `human_billing_agent_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  if (!workflow.nodes[BILLING] || !workflow.nodes[INTRO] || !workflow.nodes[CLOSE]) throw new Error('Expected nodes are missing.');
  patchBillingNode(workflow);
  removeAiPaymentFlow(workflow);
  patchEdges(workflow);
  patchPrompts(workflow, conversationConfig);

  const left = findLeftovers(workflow, conversationConfig);
  console.log(`Nodes: ${Object.keys(workflow.nodes).length} | Edges: ${Object.keys(workflow.edges).length}`);
  console.log(left.length ? `Leftovers (${left.length}):\n${left.join('\n')}` : 'No Sarah or AI-payment mentions left.');
  if (DRY_RUN) {
    fs.writeFileSync(path.join(os.tmpdir(), 'human_billing_agent_preview.json'), JSON.stringify({ workflow, conversationConfig }, null, 2));
    return console.log(`Dry run complete. Preview: ${path.join(os.tmpdir(), 'human_billing_agent_preview.json')}`);
  }
  if (left.length) throw new Error('Refusing to patch while leftovers remain.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched the human-billing agent.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
