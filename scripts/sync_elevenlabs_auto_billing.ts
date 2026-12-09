/**
 * "Alex- chat-to-Call(Automated Billing)" (agent_5501...): Alex takes the payment himself instead of
 * transferring: card first, then wire/ACH, then Zelle/Venmo/PayPal, then a person. Touches ONLY this agent
 * and its own two new tools. Safe to re-run.
 * Usage: npx tsx scripts/sync_elevenlabs_auto_billing.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { applyBlock } from './lib/billingReturnBlocks';
import { PAYMENT_STATE_BLOCK } from './lib/alexPaymentStateBlocks';
import { AUTO_BILLING_RULES, LEFTOVER_HUMAN_BILLING } from './lib/autoBillingBlocks';
import { ensureAutoBillingTools } from './lib/autoBillingTools';
import { buildAutoBillingWorkflow, rewriteHumanWording } from './lib/autoBillingWorkflow';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';

const AGENT_ID = 'agent_5501m8yeazz9ehq96am6a00s033w';
const DRY_RUN = process.argv.includes('--dry-run');

function buildBasePrompt(current: string): string {
  const withRules = applyBlock(rewriteHumanWording(current), AUTO_BILLING_RULES);
  return applyBlock(withRules, PAYMENT_STATE_BLOCK);
}

/** Every place that still tells Alex to hand billing to a person, so nothing is left behind silently. */
function findLeftovers(prompt: string, workflow: any): string[] {
  const texts: Array<[string, string]> = [['base', prompt]];
  for (const [id, n] of Object.entries(workflow.nodes) as Array<[string, any]>) texts.push([id, n.additional_prompt || '']);
  for (const [id, e] of Object.entries(workflow.edges) as Array<[string, any]>) texts.push([id, e.forward_condition?.condition || '']);
  return texts.flatMap(([where, text]) =>
    text.split('\n').filter((line) => LEFTOVER_HUMAN_BILLING.test(line)).map((line) => `${where}: ${line.trim().slice(0, 160)}`)
  );
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'} | target agent ${AGENT_ID}`);
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `auto_billing_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const tools = await ensureAutoBillingTools(DRY_RUN);
  console.log('Tools:', JSON.stringify(tools));
  buildAutoBillingWorkflow(workflow, tools);
  conversationConfig.agent.prompt.prompt = buildBasePrompt(conversationConfig.agent.prompt.prompt);

  const left = findLeftovers(conversationConfig.agent.prompt.prompt, workflow);
  console.log(left.length ? `Human-billing wording left (${left.length}):\n${left.join('\n')}` : 'No human-billing wording left.');
  if (DRY_RUN) return console.log(`Dry run: ${Object.keys(workflow.nodes).length} nodes, ${Object.keys(workflow.edges).length} edges. Nothing written.`);
  if (left.length) throw new Error('Refusing to patch while human-billing wording remains.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched the automated billing agent.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
