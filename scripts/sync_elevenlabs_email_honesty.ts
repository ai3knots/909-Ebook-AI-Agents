/**
 * Mike call, 7 Dec 2026: the caller spoke while send_email ran, ElevenLabs cancelled it ("abandoned due to user input"),
 * and Alex still said "I just sent that email". Fix: (1) with --tool, the shared send_email tool is no longer
 * cancelled by the caller speaking (changes it for every agent using it); (2) a prompt rule: never claim an email
 * went out without a success result. Idempotent, backs up first.
 * Usage: npx tsx scripts/sync_elevenlabs_email_honesty.ts --agent=<id> [--tool] [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock, type PromptBlock } from './lib/billingReturnBlocks';

const DRY_RUN = process.argv.includes('--dry-run');
const WITH_TOOL = process.argv.includes('--tool');
const AGENT_ID = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];
const TOOL_NAME = 'send_email';

export const EMAIL_HONESTY_BLOCK: PromptBlock = {
  start: '<!-- BEGIN:EMAIL_RESULT_HONESTY -->',
  end: '<!-- END:EMAIL_RESULT_HONESTY -->',
  body: `# EMAIL RESULT HONESTY (MANDATORY, OVERRIDES every other email wording)
- An email has gone out ONLY when the email tool's result says it succeeded. Before that, say only that you are sending it.
- If the result is an error, "abandoned", "cancelled", a timeout or no result at all, the email was NOT sent. Even if the author spoke or changed the subject meanwhile, NEVER say "I sent it", "it's in your inbox" or "let me know when you have it open". Say once: "Our team will make sure that reaches your inbox shortly," then answer what they asked.`,
};

async function fixTool() {
  const list = await el('/v1/convai/tools');
  const tool = (list.data?.tools || []).find((t: any) => t?.tool_config?.name === TOOL_NAME);
  if (!tool) throw new Error(`${TOOL_NAME} tool not found.`);
  if (tool.tool_config.interruption_mode === 'disable_during_tool') return console.log('Tool already runs without interruption.');
  if (DRY_RUN) return console.log(`Tool change pending (now: ${tool.tool_config.interruption_mode}).`);
  const cfg = { ...structuredClone(tool.tool_config), interruption_mode: 'disable_during_tool' };
  const res = await el(`/v1/convai/tools/${tool.id}`, { method: 'PATCH', body: JSON.stringify({ tool_config: cfg }) });
  if (!res.ok) throw new Error(`Tool PATCH failed (${res.status}): ${res.raw}`);
  console.log('send_email can no longer be cancelled by the caller speaking.');
}

async function main() {
  loadEnv();
  if (!AGENT_ID) throw new Error('Pass --agent=<id>.');
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `email_honesty_backup_${AGENT_ID}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`${agent.data.name} | ${DRY_RUN ? 'DRY RUN' : 'PATCH'} | backup: ${backup}`);

  if (WITH_TOOL) await fixTool();
  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const prompt = conversationConfig.agent.prompt;
  prompt.prompt = applyBlock(prompt.prompt, EMAIL_HONESTY_BLOCK);
  if (DRY_RUN) return console.log('Prompt change pending.');
  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
