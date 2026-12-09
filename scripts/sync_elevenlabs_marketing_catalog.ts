/**
 * Puts the LIVE marketing catalog (src/lib/marketing/catalog.ts) on the voice agent: marketing node prompt,
 * knowledge base, base-prompt note, edge wording and the email tool description. The node and its edges stay.
 * Idempotent, backs up first. Run AFTER deploying the code, because the email tool calls the live site.
 * Usage: npx tsx scripts/sync_elevenlabs_marketing_catalog.ts [--dry-run] [--agent=<id>] [--out=<file>]
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { MARKETING_BASE_BLOCK, buildMarketingNodeBody, marketingClientBlock, marketingPriceGuardBlock, rewriteEdgeText } from './lib/marketingCatalogBlocks';
import { MARKETING_NO_COUPON_BLOCK } from './lib/planPlatformBlocks';
import { buildMarketingKnowledgeBaseMarkdown } from '../src/lib/marketingPlansConfig';
import { activeKeys, activePriceList, ALL_PLANS } from '../src/lib/marketing/catalog';

const AGENT_ID = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1] || 'agent_9401m8sa4jzdezjam3cter7zhd12';
const OUT = process.argv.find((a) => a.startsWith('--out='))?.split('=')[1];
const DRY_RUN = process.argv.includes('--dry-run');
/** Leaves the shared email tool alone, for trying the change on a copy of the agent. */
const SKIP_TOOL = process.argv.includes('--skip-tool');
const MARKETING_NODE = 'node_mkt_plan_presentation';
/** Authors who need publishing as well are often handled here, so it needs the marketing rules and email tool. */
const PUBLISHING_NODE = 'node_01kz8nwhkyeqkb3qvqj5q1r6vr';
const MARKETING_EMAIL_TOOL = 'tool_8601m0wn1wwdf7kvmpdwe90eyqs1';
const EMAIL_TOOL_ID = 'tool_8601m0wn1wwdf7kvmpdwe90eyqs1';
const KB_PREFIX = 'MPH Marketing Plans';
const KB_TEXT = buildMarketingKnowledgeBaseMarkdown();
const KB_NAME = `${KB_PREFIX} (${crypto.createHash('sha1').update(KB_TEXT).digest('hex').slice(0, 8)})`;
const LEFTOVER = /\b(silver|gold marketing|gold bundle|starter bundle|starter\/silver)\b|\$1,499 to \$1,999|\$4,000|\$6,000 to|included Complimentary/i;

function patchNodePrompt(prompt: string): string {
  const start = prompt.indexOf('# Role & Tone');
  if (start < 0) throw new Error('Marketing node: "# Role & Tone" section not found.');
  const gate = prompt.indexOf('<!-- BEGIN:MKT_EMAIL_GATE -->');
  const tail = gate > start ? prompt.slice(gate) : '';
  const withoutGuards = tail.replace(/<!-- BEGIN:MKT_PRICE_GUARD -->[\s\S]*?<!-- END:MKT_PRICE_GUARD -->\s*/g, '');
  const guard = marketingPriceGuardBlock();
  const rebuilt = `${prompt.slice(0, start)}${buildMarketingNodeBody(KB_NAME)}\n\n${withoutGuards.trimEnd()}\n\n${guard.start}\n${guard.body}\n${guard.end}`;
  return applyBlock(rebuilt, MARKETING_NO_COUPON_BLOCK);
}

async function ensureKnowledgeBase(): Promise<string> {
  const list = await el(`/v1/convai/knowledge-base?search=${encodeURIComponent(KB_PREFIX)}&page_size=100`);
  const found = (list.data?.documents || []).find((d: any) => d.name === KB_NAME);
  if (found) return found.id;
  if (DRY_RUN) return 'new-document-created-on-live-run';
  const created = await el('/v1/convai/knowledge-base/text', { method: 'POST', body: JSON.stringify({ name: KB_NAME, text: KB_TEXT }) });
  if (!created.ok) throw new Error(`Knowledge base create failed (${created.status}): ${created.raw}`);
  return created.data.id;
}

function patchAgent(workflow: any, conversationConfig: any, kbId: string): string[] {
  const node = workflow.nodes[MARKETING_NODE];
  if (!node) throw new Error('Marketing node not found.');
  node.additional_prompt = patchNodePrompt(node.additional_prompt);
  const others = (node.additional_knowledge_base || []).filter((d: any) => !/marketing/i.test(d.name));
  node.additional_knowledge_base = [...others, { type: 'text', name: KB_NAME, id: kbId, usage_mode: 'auto' }];
  node.additional_prompt = applyBlock(node.additional_prompt, marketingClientBlock());
  const publishing = workflow.nodes[PUBLISHING_NODE];
  if (!publishing) throw new Error('Publishing node not found.');
  publishing.additional_prompt = applyBlock(
    publishing.additional_prompt.replace(/send_global_email or send_marketing_plans_all from this node/g, 'send_global_email from this node'),
    marketingClientBlock()
  );
  publishing.additional_tool_ids = [...new Set([...(publishing.additional_tool_ids || []), MARKETING_EMAIL_TOOL])];
  const prompt = conversationConfig.agent.prompt;
  prompt.prompt = applyBlock(applyBlock(prompt.prompt, MARKETING_BASE_BLOCK()), marketingClientBlock());
  for (const edge of Object.values<any>(workflow.edges)) {
    const c = edge.forward_condition;
    if (c?.condition) c.condition = rewriteEdgeText(c.condition);
    if (c?.label) c.label = rewriteEdgeText(c.label);
  }
  const left: string[] = [];
  if (LEFTOVER.test(node.additional_prompt)) left.push('marketing node: ' + node.additional_prompt.match(LEFTOVER)![0]);
  for (const [id, e] of Object.entries<any>(workflow.edges)) if (LEFTOVER.test(JSON.stringify(e.forward_condition || {}))) left.push(`edge ${id}`);
  return left;
}

async function patchEmailTool() {
  const tool = await el(`/v1/convai/tools/${EMAIL_TOOL_ID}`);
  if (!tool.ok) throw new Error(`Tool fetch failed (${tool.status})`);
  const config = tool.data.tool_config;
  const names = activeKeys().map((k) => ALL_PLANS[k].name).join(' and ');
  const description = `Send the marketing plans proposal email with the plans sold today (${names}; ${activePriceList()}). Pass 'to', the author's first 'name', and planType 'all'. Do not pass any price fields.`;
  if (config.description === description) return console.log('Email tool description already up to date.');
  console.log(`Email tool description (shared with other agents):\n  old: ${config.description}\n  new: ${description}`);
  if (DRY_RUN) return;
  const res = await el(`/v1/convai/tools/${EMAIL_TOOL_ID}`, { method: 'PATCH', body: JSON.stringify({ tool_config: { ...config, description } }) });
  if (!res.ok) throw new Error(`Tool PATCH failed (${res.status}): ${res.raw}`);
}

async function main() {
  loadEnv();
  console.log(`=== ${AGENT_ID} | ${DRY_RUN ? 'DRY RUN' : 'LIVE'} ===`);
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `marketing_catalog_backup_${AGENT_ID}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const kbId = await ensureKnowledgeBase();
  console.log(`Knowledge base: ${KB_NAME} -> ${kbId}`);
  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const before = JSON.stringify({ workflow, conversationConfig });
  const left = patchAgent(workflow, conversationConfig, kbId);
  const changed = JSON.stringify({ workflow, conversationConfig }) !== before;
  if (OUT) fs.writeFileSync(OUT, workflow.nodes[MARKETING_NODE].additional_prompt, 'utf8');
  console.log(left.length ? `Old marketing text left in: ${left.join('; ')}` : 'No old marketing bundle text left.');
  console.log(changed ? 'Agent changes pending.' : 'Agent already up to date.');
  if (left.length) throw new Error('Refusing to patch while old text remains.');
  if (!SKIP_TOOL) await patchEmailTool();
  if (DRY_RUN || !changed) return console.log(DRY_RUN ? 'Dry run, nothing written.' : 'Nothing to patch.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
