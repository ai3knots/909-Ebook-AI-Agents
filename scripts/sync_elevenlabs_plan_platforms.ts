/**
 * Kickstarter is AMAZON ONLY, and Alex asks "Amazon only, or multiple platforms?" before choosing a plan.
 * For each live-chat voice agent:
 *  - rewrites the old "Kickstarter ... distribution to 5 platforms" lines (base prompt and every node)
 *  - base prompt: PLAN_PLATFORMS facts block
 *  - Publishing Process & Plan Presentation node: PLATFORM_DISCOVERY block (question, no instant pitch, plan matching)
 *  - Marketing Plans node: MARKETING_NO_COUPON block (no invented coupon price for marketing bundles)
 * Text comes from src/lib/publishingPlans.ts via scripts/lib/planPlatformBlocks.ts. Idempotent, backs up first.
 * Usage: npx tsx scripts/sync_elevenlabs_plan_platforms.ts [--dry-run] [--agent=<id>]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { KICKSTARTER_PLATFORM_REWRITES, MARKETING_NO_COUPON_BLOCK, PLAN_PLATFORMS_BLOCK, PLATFORM_DISCOVERY_BLOCK } from './lib/planPlatformBlocks';

const DEFAULT_AGENTS = [
  'agent_9401m8sa4jzdezjam3cter7zhd12', // Alex - chat-to-Call (Human Billing)
  'agent_2501m8p8vdz2fd2baf5qne4teqmp', // Alex billing agent
];
const PUBLISHING_NODE = 'node_01kz8nwhkyeqkb3qvqj5q1r6vr';
const MARKETING_NODE = 'node_mkt_plan_presentation';
const DRY_RUN = process.argv.includes('--dry-run');
const ONLY = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];
const LEFTOVER = /kick\s*start[^\n]{0,200}(?:distribution|publication|publish\w*)\s+(?:to|across|on)\s+(?:5|five)\s+(?:major\s+)?platforms/i;

const rewrite = (text: string) => KICKSTARTER_PLATFORM_REWRITES.reduce((t, [re, to]) => t.replace(re, to), String(text || ''));

function patchAgent(workflow: any, conversationConfig: any): string[] {
  const p = conversationConfig.agent.prompt;
  p.prompt = applyBlock(rewrite(p.prompt), PLAN_PLATFORMS_BLOCK);
  for (const node of Object.values<any>(workflow.nodes)) {
    if (node.additional_prompt) node.additional_prompt = rewrite(node.additional_prompt);
  }
  const pub = workflow.nodes[PUBLISHING_NODE];
  if (!pub) throw new Error(`Publishing node ${PUBLISHING_NODE} not found.`);
  pub.additional_prompt = applyBlock(pub.additional_prompt, PLATFORM_DISCOVERY_BLOCK);
  const mkt = workflow.nodes[MARKETING_NODE];
  if (mkt) mkt.additional_prompt = applyBlock(mkt.additional_prompt, MARKETING_NO_COUPON_BLOCK);

  const left: string[] = [];
  if (LEFTOVER.test(p.prompt)) left.push('base_prompt');
  for (const [id, node] of Object.entries<any>(workflow.nodes)) if (LEFTOVER.test(node.additional_prompt || '')) left.push(`${id} (${node.label})`);
  return left;
}

async function syncAgent(agentId: string) {
  console.log(`\n=== ${agentId} | ${DRY_RUN ? 'DRY RUN' : 'LIVE'} ===`);
  const agent = await el(`/v1/convai/agents/${agentId}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `plan_platforms_backup_${agentId}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const before = JSON.stringify({ workflow, conversationConfig });
  const left = patchAgent(workflow, conversationConfig);
  const changed = JSON.stringify({ workflow, conversationConfig }) !== before;
  console.log(left.length ? `Leftover Kickstarter 5-platform text in: ${left.join(', ')}` : 'No Kickstarter 5-platform text left.');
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
