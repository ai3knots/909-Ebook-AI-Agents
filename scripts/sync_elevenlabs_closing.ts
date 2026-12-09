/**
 * New close: ask, 50% down, $100 down, stop. Patches the general prompt, the four plan steps and the billing step.
 * With --tool it also adds total_amount to create_invoice_link. Idempotent, backs up first.
 * DEPLOY THE SERVER FIRST on a live agent: an old server ignores total_amount and records a part payment as the price.
 * Usage: npx tsx scripts/sync_elevenlabs_closing.ts --agent=<id> [--tool] [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { BILLING_NODE, BILLING_PART_PAYMENT_BLOCK, CLOSING_BLOCK, FORMS_NODE, LEFTOVER, PLAN_NODES, PM_HANDOVER_BLOCK, REWRITES } from './lib/closingBlocks';

const DRY_RUN = process.argv.includes('--dry-run');
const WITH_TOOL = process.argv.includes('--tool');
const AGENT_ID = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];

const rewrite = (text: string) => REWRITES.reduce((t, [re, to]) => t.replace(re, to), String(text || '').replace(/\r\n/g, '\n'));

function patchAgent(workflow: any, conversationConfig: any): string[] {
  const prompt = conversationConfig.agent.prompt;
  prompt.prompt = applyBlock(rewrite(prompt.prompt), CLOSING_BLOCK);
  for (const id of PLAN_NODES) {
    const node = workflow.nodes[id];
    if (!node) throw new Error(`Plan step ${id} not found.`);
    node.additional_prompt = applyBlock(rewrite(node.additional_prompt), CLOSING_BLOCK);
  }
  const billing = workflow.nodes[BILLING_NODE];
  billing.additional_prompt = applyBlock(billing.additional_prompt, BILLING_PART_PAYMENT_BLOCK);
  const forms = workflow.nodes[FORMS_NODE];
  forms.additional_prompt = applyBlock(forms.additional_prompt, PM_HANDOVER_BLOCK);

  const texts: Array<[string, string]> = [['general prompt', prompt.prompt], ...PLAN_NODES.map((id): [string, string] => [id, workflow.nodes[id].additional_prompt])];
  return texts.flatMap(([name, text]) => {
    const found = text.match(LEFTOVER);
    return found ? [`${name}: "${found[0]}"`] : [];
  });
}

async function addTotalAmountParam() {
  const list = await el('/v1/convai/tools');
  const tool = (list.data?.tools || []).find((t: any) => t?.tool_config?.name === 'create_invoice_link');
  if (!tool) throw new Error('create_invoice_link tool not found.');
  const cfg = structuredClone(tool.tool_config);
  const props = cfg.api_schema.request_body_schema.properties;
  if (props.total_amount) return console.log('Tool already has total_amount.');
  props.total_amount = { ...props.amount, description: 'Only for a part payment: the full agreed price in dollars, digits only' };
  props.amount = { ...props.amount, description: 'The amount to pay today in dollars, digits only (the full agreed price, or the part payment)' };
  if (DRY_RUN) return console.log('Tool change pending.');
  const res = await el(`/v1/convai/tools/${tool.id}`, { method: 'PATCH', body: JSON.stringify({ tool_config: cfg }) });
  if (!res.ok) throw new Error(`Tool PATCH failed (${res.status}): ${res.raw}`);
  console.log('Tool now accepts total_amount.');
}

async function main() {
  loadEnv();
  if (!AGENT_ID) throw new Error('Pass --agent=<id>.');
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `closing_backup_${AGENT_ID}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`${agent.data.name} | ${DRY_RUN ? 'DRY RUN' : 'PATCH'} | backup: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const left = patchAgent(workflow, conversationConfig);
  if (left.length) throw new Error(`Old closing rules still present:\n${left.join('\n')}`);
  if (WITH_TOOL) await addTotalAmountParam();
  if (DRY_RUN) return console.log('Agent change pending.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
