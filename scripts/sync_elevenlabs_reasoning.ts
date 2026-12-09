/**
 * Sets the LLM reasoning effort of ONE voice agent (base prompt + every node that sets its own LLM).
 * Raised minimal -> low on 2026-12-02 to test better rule-following ("I completely understand", workflow misfires).
 * Backs up first. Usage: npx tsx scripts/sync_elevenlabs_reasoning.ts --agent=<id> --effort=low|minimal|medium [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';

const AGENT_ID = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];
const EFFORT = process.argv.find((a) => a.startsWith('--effort='))?.split('=')[1];
const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  if (!AGENT_ID || !EFFORT) throw new Error('Usage: --agent=<id> --effort=<minimal|low|medium> [--dry-run]');
  loadEnv();
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `reasoning_backup_${AGENT_ID}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  console.log(`Base: ${conversationConfig.agent.prompt.reasoning_effort} -> ${EFFORT}`);
  conversationConfig.agent.prompt.reasoning_effort = EFFORT;
  let nodes = 0;
  for (const node of Object.values<any>(workflow.nodes)) {
    const p = node.conversation_config?.agent?.prompt;
    if (!p?.llm) continue;
    p.reasoning_effort = EFFORT;
    nodes++;
  }
  console.log(`Nodes with their own LLM set to ${EFFORT}: ${nodes}`);
  if (DRY_RUN) return console.log('Dry run, nothing written.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  const after = await el(`/v1/convai/agents/${AGENT_ID}`);
  const nodeEfforts = Object.values<any>(after.data.workflow.nodes).map((n) => n.conversation_config?.agent?.prompt?.reasoning_effort).filter(Boolean);
  console.log(`Verified: base=${after.data.conversation_config.agent.prompt.reasoning_effort}, nodes=${[...new Set(nodeEfforts)].join(',') || 'inherit'} (${nodeEfforts.length})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
