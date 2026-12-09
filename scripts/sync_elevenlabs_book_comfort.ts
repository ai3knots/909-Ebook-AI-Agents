/**
 * "Talk about the book first": rewrites the Discovery step, delivers the process in small parts and routes new
 * publishing calls through Discovery. Touches nothing else. Idempotent, backs up first.
 * Usage: npx tsx scripts/sync_elevenlabs_book_comfort.ts --agent=<id> [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import { DISCOVERY_HEAD, DISCOVERY_MEMORY_HEADING, EDGE_CONDITIONS, NEW_EDGES, NODE, SMALL_PARTS_BLOCK } from './lib/bookComfortBlocks';

const DRY_RUN = process.argv.includes('--dry-run');
const AGENT_ID = process.argv.find((a) => a.startsWith('--agent='))?.split('=')[1];

function patchPrompts(workflow: any) {
  const discovery = workflow.nodes[NODE.discovery];
  const process_ = workflow.nodes[NODE.howWeWork];
  const memoryAt = discovery?.additional_prompt?.indexOf(DISCOVERY_MEMORY_HEADING) ?? -1;
  if (memoryAt < 0 || !process_) throw new Error('Discovery or process step is not in the expected shape.');
  discovery.additional_prompt = `${DISCOVERY_HEAD}\n\n${discovery.additional_prompt.slice(memoryAt)}`;
  process_.additional_prompt = applyBlock(process_.additional_prompt, SMALL_PARTS_BLOCK);
}

function patchRoutes(workflow: any) {
  for (const [id, condition] of Object.entries(EDGE_CONDITIONS)) {
    const edge = workflow.edges[id];
    if (edge?.forward_condition?.type !== 'llm') throw new Error(`Route ${id} not found or not an LLM route.`);
    edge.forward_condition.condition = condition;
  }
  for (const { id, source, target, condition } of NEW_EDGES) {
    if (!workflow.nodes[source] || !workflow.nodes[target]) throw new Error(`Missing step for route ${id}.`);
    const existing = workflow.edges[id];
    // Keep the fields ElevenLabs adds on save, so a re-run changes nothing.
    workflow.edges[id] = existing
      ? { ...existing, forward_condition: { ...existing.forward_condition, condition } }
      : { source, target, forward_condition: { label: null, type: 'llm', condition }, backward_condition: null };
    const order: string[] = workflow.nodes[source].edge_order || [];
    if (!order.includes(id)) workflow.nodes[source].edge_order = [...order, id];
  }
}

async function main() {
  loadEnv();
  if (!AGENT_ID) throw new Error('Pass --agent=<id>.');
  const agent = await el(`/v1/convai/agents/${AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `book_comfort_backup_${AGENT_ID}_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`${agent.data.name} | ${DRY_RUN ? 'DRY RUN' : 'PATCH'} | backup: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const before = JSON.stringify(workflow);
  patchPrompts(workflow);
  patchRoutes(workflow);
  if (JSON.stringify(workflow) === before) return console.log('Already up to date.');
  if (DRY_RUN) return console.log('Changes pending.');

  const res = await el(`/v1/convai/agents/${AGENT_ID}`, { method: 'PATCH', body: JSON.stringify({ conversation_config: conversationConfig, workflow }) });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
