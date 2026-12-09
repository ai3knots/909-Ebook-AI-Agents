/**
 * Billing prompt + payment awareness for the Alex billing agent (agent_2501...). Idempotent, backs up first:
 *  - Billing & Payment node prompt = ALEX_BILLING_PROMPT (RESUME MODE covers callbacks AND open invoices)
 *  - base prompt PAYMENT_STATE block (billing plan / amount / status as reference on every call)
 *  - gated Intro edges: open invoice -> Billing, paid -> Send Forms (billing_state check AND transcript check)
 *  - open-invoice exception on the four plan -> billing edges
 *  - share_token placeholder (seeded per call from the saved invoice token)
 * Leaves tools, other nodes and other edges untouched (the full sync_elevenlabs_alex_billing.ts rewrites those).
 * Usage: npx tsx scripts/sync_elevenlabs_alex_billing_prompt.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { ALEX_BILLING_PROMPT } from './lib/alexBillingBlocks';
import {
  INTRO_TO_BILLING_EDGE_ID,
  INTRO_TO_FORMS_EDGE_ID,
  OPEN_INVOICE_CLAUSE,
  OPEN_INVOICE_MARKER,
  PAYMENT_STATE_BLOCK,
  buildIntroToBillingEdge,
  buildIntroToFormsEdge,
} from './lib/alexPaymentStateBlocks';

const AGENT_ID = 'agent_2501m8p8vdz2fd2baf5qne4teqmp';
const INTRO_NODE_ID = 'node_01kz8mgmczea48cgjgrernc1g9';
const BILLING_NODE_ID = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
const FORMS_NODE_ID = 'node_billing_send_forms';
const PLAN_TO_BILLING_EDGES = [
  'edge_01kz8pf0t0e8ss0vvq1k4b7z14',
  'edge_gw_plan_to_transfer',
  'edge_ab_plan_to_transfer',
  'edge_mkt_plan_to_transfer',
];
const DRY_RUN = process.argv.includes('--dry-run');

type Change = string;

function patchBillingPrompt(workflow: any, changes: Change[]) {
  const node = workflow.nodes[BILLING_NODE_ID];
  if (!node) throw new Error(`Billing node ${BILLING_NODE_ID} not found`);
  if (node.additional_prompt === ALEX_BILLING_PROMPT) return;
  changes.push(`billing prompt ${node.additional_prompt.length} -> ${ALEX_BILLING_PROMPT.length} chars`);
  node.additional_prompt = ALEX_BILLING_PROMPT;
}

function patchBasePrompt(conversationConfig: any, changes: Change[]) {
  const prompt = conversationConfig.agent.prompt;
  const next = applyBlock(prompt.prompt, PAYMENT_STATE_BLOCK);
  if (next === prompt.prompt) return;
  changes.push(`base prompt PAYMENT_STATE block (${prompt.prompt.length} -> ${next.length} chars)`);
  prompt.prompt = next;
}

/** Compares edges while ignoring the enum/prompt fields ElevenLabs adds to llm nodes on save. */
function edgeSignature(edge: any): string {
  return JSON.stringify(edge ?? null, (key, value) => (key === 'enum' || key === 'prompt' ? undefined : value));
}

function patchIntroEdges(workflow: any, changes: Change[]) {
  const wanted: Record<string, any> = {
    [INTRO_TO_BILLING_EDGE_ID]: buildIntroToBillingEdge(INTRO_NODE_ID, BILLING_NODE_ID),
    [INTRO_TO_FORMS_EDGE_ID]: buildIntroToFormsEdge(INTRO_NODE_ID, FORMS_NODE_ID),
  };
  for (const [id, edge] of Object.entries(wanted)) {
    if (edgeSignature(workflow.edges[id]) === edgeSignature(edge)) continue;
    changes.push(`${workflow.edges[id] ? 'update' : 'add'} edge ${id}`);
    workflow.edges[id] = edge;
  }
  const intro = workflow.nodes[INTRO_NODE_ID];
  const rest = (intro.edge_order || []).filter((id: string) => !(id in wanted));
  const order = [...Object.keys(wanted), ...rest];
  if (JSON.stringify(order) !== JSON.stringify(intro.edge_order)) {
    changes.push('Intro edge_order: payment edges first');
    intro.edge_order = order;
  }
}

function patchPlanEdges(workflow: any, changes: Change[]) {
  for (const id of PLAN_TO_BILLING_EDGES) {
    const fc = workflow.edges[id]?.forward_condition;
    if (!fc || fc.type !== 'llm') throw new Error(`Plan edge ${id} missing or not an llm condition`);
    const base = String(fc.condition).split(`\n${OPEN_INVOICE_MARKER}`)[0];
    const next = base + OPEN_INVOICE_CLAUSE;
    if (fc.condition === next) continue;
    changes.push(`open-invoice exception on ${id}`);
    fc.condition = next;
  }
}

function patchPlaceholders(conversationConfig: any, changes: Change[]) {
  const ph = conversationConfig.agent.dynamic_variables.dynamic_variable_placeholders;
  if ('share_token' in ph) return;
  changes.push('placeholder share_token = ""');
  ph.share_token = '';
}

async function main() {
  loadEnv();
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `alex_billing_prompt_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const changes: Change[] = [];
  patchBillingPrompt(workflow, changes);
  patchBasePrompt(conversationConfig, changes);
  patchIntroEdges(workflow, changes);
  patchPlanEdges(workflow, changes);
  patchPlaceholders(conversationConfig, changes);

  if (!changes.length) return console.log('Everything already up to date.');
  console.log(`Changes:\n - ${changes.join('\n - ')}`);
  if (DRY_RUN) return console.log('Dry run: nothing written.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Agent patched.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
