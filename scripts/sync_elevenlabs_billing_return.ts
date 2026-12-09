/**
 * Billing (Sarah) -> back to Alex. Fixes: a pending-payment author who has plan questions, wants to think,
 * or asks for Alex was stuck with Sarah (who invented plan facts) or sent to the human billing line.
 *  - 4 return paths Sarah -> the matching Alex plan node (backward condition on each Plan -> Sarah edge)
 *  - Sarah prompt: payment only, never invent facts, hand back to Alex
 *  - human-handoff edge/prompt: real billing problems only, no "connecting you back" wording
 *  - Alex plan nodes: re-entry rule after returning from Sarah
 * Idempotent (marker blocks), backs up the live agent first.
 * Usage: npx tsx scripts/sync_elevenlabs_billing_return.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { ALEX_RETURN_BLOCK, HUMAN_BLOCK, SARAH_BLOCK, applyBlock } from './lib/billingReturnBlocks';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const BILLING_NODE_ID = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
const HUMAN_NODE_ID = 'node_billing_human_handoff';
const BILLING_TO_HUMAN_EDGE_ID = 'edge_billing_to_human';
const DRY_RUN = process.argv.includes('--dry-run');

const TRACKS = [
  { id: 'pub', node: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr', edge: 'edge_01kz8pf0t0e8ss0vvq1k4b7z14', label: 'Publishing', match: 'service_track is "publishing", or is empty/unknown and the plan is a normal publishing plan' },
  { id: 'gw', node: 'node_gw_plan_presentation', edge: 'edge_gw_plan_to_transfer', label: 'Ghostwriting', match: 'service_track is "ghostwriting" or the plan is a ghostwriting plan' },
  { id: 'ab', node: 'node_ab_plan_presentation', edge: 'edge_ab_plan_to_transfer', label: 'Audiobook', match: 'service_track is "audiobook" or the plan is an audiobook plan' },
  { id: 'mkt', node: 'node_mkt_plan_presentation', edge: 'edge_mkt_plan_to_transfer', label: 'Marketing', match: 'service_track is "marketing" or the plan is a marketing bundle' },
];

const RETURN_WHEN =
  'The author is NOT ready to pay right now, wants to think or hold off, asks anything that is not about the payment itself (what a plan includes, how the process works, timelines, rights, discounts, comparing plans), or asks to go back to or speak with Alex.';
const RETURN_NEVER =
  ' NEVER use this edge when the author wants to pay by card over the phone, disputes the amount, asks for a refund or a real person, or a billing tool failed.';
const HUMAN_CONDITION =
  'ONLY for a real billing problem: a billing tool failed or timed out, payment status is unclear, the author asks for a real person or human, is upset, disputes the amount or asks for a refund, wants to pay by card over the phone, or the agreed amount is unclear. NEVER use this edge when the author is not ready to pay, wants more information or has questions about the plan, or wants to go back to Alex: those use the return-to-Alex edges.';

/**
 * ElevenLabs edges are bidirectional (a second Sarah -> Plan edge is rejected as a duplicate), so the way
 * back to Alex is the backward_condition of the existing Plan -> Sarah edge.
 */
function addReturnConditions(workflow: any): string[] {
  const added: string[] = [];
  for (const t of TRACKS) {
    const edge = workflow.edges[t.edge];
    if (!edge || !workflow.nodes[t.node]) continue;
    edge.backward_condition = {
      label: `Not ready to pay / plan questions -> back to Alex (${t.label})`,
      exit_slot: { type: 'any' },
      type: 'llm',
      condition: `Use ONLY when ${t.match}. ${RETURN_WHEN}${RETURN_NEVER}`,
    };
    added.push(t.label);
  }
  return added;
}

function patchPrompts(workflow: any) {
  const billing = workflow.nodes[BILLING_NODE_ID];
  billing.additional_prompt = applyBlock(billing.additional_prompt, SARAH_BLOCK);
  const human = workflow.nodes[HUMAN_NODE_ID];
  human.additional_prompt = applyBlock(human.additional_prompt, HUMAN_BLOCK);
  for (const t of TRACKS) {
    const node = workflow.nodes[t.node];
    if (node) node.additional_prompt = applyBlock(node.additional_prompt, ALEX_RETURN_BLOCK);
  }
}

function applyAll(workflow: any): string[] {
  const edges = addReturnConditions(workflow);
  workflow.edges[BILLING_TO_HUMAN_EDGE_ID].forward_condition.condition = HUMAN_CONDITION;
  patchPrompts(workflow);
  return edges;
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);
  const alex = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  if (!alex.ok) throw new Error(`Fetch failed (${alex.status}): ${alex.raw}`);
  const backup = path.join(os.tmpdir(), `alex_billing_return_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(alex.data);
  console.log('Return (backward) conditions set for:', applyAll(workflow).join(', '));
  console.log('Billing edge order (unchanged):', workflow.nodes[BILLING_NODE_ID].edge_order);
  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');

  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched live.');
}

main().catch((e) => { console.error(e); process.exit(1); });
