/**
 * Replaces the repeated "any questions?" / "would you like to move forward?" closing loop in the plan nodes
 * with ONE clear closing question. Idempotent (marker block), backs up first.
 * Usage: npx tsx scripts/sync_elevenlabs_single_close.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const PLAN_NODE_IDS = ['node_01kz8nwhkyeqkb3qvqj5q1r6vr', 'node_gw_plan_presentation', 'node_ab_plan_presentation', 'node_mkt_plan_presentation'];
const START = '<!-- BEGIN:SINGLE_CLOSE -->';
const END = '<!-- END:SINGLE_CLOSE -->';
const DRY_RUN = process.argv.includes('--dry-run');

const BLOCK = `${START}
# ONE CLEAR CLOSING QUESTION (MANDATORY, OVERRIDES THE QUESTIONS GATE, STEP 5A/5B/CLOSE WORDING AND BILLING HANDOFF LINE BELOW)
Ask the closing question ONCE per call, and only when the plan and price (or the agreed courtesy rate or deposit) are fully settled and the author has no open question or objection. Answer discount, payment or other questions WITHOUT adding the closing question to that reply. When the time comes, ask EXACTLY ONE closing question that also announces Sarah, in your own warm words: "Shall we go ahead? I will bring in Sarah from our billing team to take care of your payment, or do you have any questions first?"
- If they have questions: answer them briefly, then ask only "Shall we go ahead with billing, then?" once.
- If they say yes, ok, sure, go ahead or anything clearly positive: say NOTHING more and ask NOTHING else; Sarah has already been announced by your question and the workflow moves on to her.
- A clear "no questions" is NOT a "no" to billing. Only an explicit refusal means they are not ready: ask ONE gentle question about what is holding them back, never repeat the closing question, and never say the same thing twice.
- Never ask "do you have any questions" and "would you like to move forward" as two separate turns, and never say transfer or connect you.
${END}`;

function patchNodes(workflow: any): string[] {
  const done: string[] = [];
  for (const id of PLAN_NODE_IDS) {
    const node = workflow.nodes?.[id];
    if (!node) continue;
    const rest = String(node.additional_prompt || '').replace(new RegExp(`${START}[\\s\\S]*?${END}\\n*`), '');
    node.additional_prompt = `${BLOCK}\n\n${rest}`;
    done.push(node.label);
  }
  return done;
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);
  const alex = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  if (!alex.ok) throw new Error(`Fetch failed (${alex.status}): ${alex.raw}`);
  const backup = path.join(os.tmpdir(), `alex_close_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(alex.data);
  console.log('Patched:', patchNodes(workflow));
  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');

  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched live.');
}

main().catch((e) => { console.error(e); process.exit(1); });
