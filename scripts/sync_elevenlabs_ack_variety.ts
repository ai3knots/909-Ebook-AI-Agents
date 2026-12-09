/**
 * Stops Alex repeating "I completely understand" on calls: rewrites the example lines that taught the stock
 * openers (base prompt + every node) and adds the HOW YOU START A REPLY rule to the base prompt.
 * Idempotent, backs up first. Usage: npx tsx scripts/sync_elevenlabs_ack_variety.ts [--dry-run] [--agent=<id>]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { ACK_LEFTOVER, ACK_NODE_IDS, ACK_REWRITES, ACK_VARIETY_BLOCK, ACK_VARIETY_NODE_BLOCK } from './lib/ackVarietyBlocks';

const DEFAULT_AGENTS = [
  'agent_9401m8sa4jzdezjam3cter7zhd12', // Alex - chat-to-Call (Human Billing)
  'agent_2501m8p8vdz2fd2baf5qne4teqmp', // Alex billing agent
];
const DRY_RUN = process.argv.includes('--dry-run');
const ONLY = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];

const rewrite = (text: string) => ACK_REWRITES.reduce((t, [re, to]) => t.replace(re, to), String(text || ''));
/** Drops the rule block and lines that already FORBID the phrase (e.g. 'Avoid phrases like "I completely understand."'). */
const withoutRule = (text: string) =>
  String(text || '')
    .replace(new RegExp(`${ACK_VARIETY_BLOCK.start}[\\s\\S]*?${ACK_VARIETY_BLOCK.end}`), '')
    .replace(new RegExp(`${ACK_VARIETY_NODE_BLOCK.start}[\\s\\S]*?${ACK_VARIETY_NODE_BLOCK.end}`), '')
    .replace(/(?:avoid|never)[^.\n]{0,40}"I (?:completely|totally) understand[^"]*"/gi, '');

function patchAgent(workflow: any, conversationConfig: any): string[] {
  const p = conversationConfig.agent.prompt;
  p.prompt = applyBlock(rewrite(p.prompt), ACK_VARIETY_BLOCK);
  for (const node of Object.values<any>(workflow.nodes)) {
    if (node.additional_prompt) node.additional_prompt = rewrite(node.additional_prompt);
  }
  for (const id of ACK_NODE_IDS) {
    const node = workflow.nodes[id];
    if (node) node.additional_prompt = applyBlock(node.additional_prompt || '', ACK_VARIETY_NODE_BLOCK);
  }
  const left: string[] = [];
  if (ACK_LEFTOVER.test(withoutRule(p.prompt))) left.push('base_prompt');
  for (const [id, node] of Object.entries<any>(workflow.nodes)) if (ACK_LEFTOVER.test(withoutRule(node.additional_prompt))) left.push(`${id} (${node.label})`);
  return left;
}

async function syncAgent(agentId: string) {
  console.log(`\n=== ${agentId} | ${DRY_RUN ? 'DRY RUN' : 'LIVE'} ===`);
  const agent = await el(`/v1/convai/agents/${agentId}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `ack_variety_backup_${agentId}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const before = JSON.stringify({ workflow, conversationConfig });
  const left = patchAgent(workflow, conversationConfig);
  const changed = JSON.stringify({ workflow, conversationConfig }) !== before;
  console.log(left.length ? `"I completely understand" still taught in: ${left.join(', ')}` : 'No "I completely understand" left in the prompts.');
  console.log(changed ? 'Changes pending.' : 'Already up to date.');
  if (left.length) throw new Error('Refusing to patch while leftovers remain.');
  if (DRY_RUN || !changed) return;

  const res = await el(`/v1/convai/agents/${agentId}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

async function main() {
  loadEnv();
  for (const id of ONLY ? [ONLY] : DEFAULT_AGENTS) await syncAgent(id);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
