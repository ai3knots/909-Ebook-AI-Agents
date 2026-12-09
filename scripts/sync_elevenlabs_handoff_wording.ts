/**
 * Removes "live transfer" wording that makes the Billing (Sarah) node announce "I am bringing in Sarah".
 * Edge labels/conditions into billing and one base-prompt sentence now say "move to billing" instead.
 * Idempotent, backs up first. Usage: npx tsx scripts/sync_elevenlabs_handoff_wording.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const BILLING_NODE_ID = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
const PLAN_NODE_IDS = ['node_01kz8nwhkyeqkb3qvqj5q1r6vr', 'node_gw_plan_presentation', 'node_ab_plan_presentation', 'node_mkt_plan_presentation'];
const HS = '<!-- BEGIN:BILLING_ANNOUNCE -->';
const HE = '<!-- END:BILLING_ANNOUNCE -->';
const ANNOUNCE_BLOCK = `${HS}
# BILLING HANDOFF LINE (MANDATORY, OVERRIDES ANY EARLIER 'TRANSFER' WORDING)
When the author has agreed to move forward and has no questions left, YOU say exactly ONE warm sentence in this node: "Wonderful, let me bring in Sarah from our billing team, she will take care of your payment with you." Then stop and wait for the author to answer. Never say transfer, live onboarding specialist, billing desk or give a phone number. Sarah herself will never announce herself being brought in, so this sentence must come from you, before the workflow moves on.
${HE}`;
const ANNOUNCE_CLAUSE =
  '(4) The agent has ALREADY told the caller, in its most recent message, that it is bringing in Sarah from the billing team (the announcement must have been spoken before this move happens).\n';
const DRY_RUN = process.argv.includes('--dry-run');

const reword = (s: string) =>
  s
    .replace(/-> Live Transfer/g, '-> Billing (Sarah)')
    .replace(/trigger transfer to the live onboarding specialist/g, 'trigger the move to billing (Sarah)');

function addAnnounceClause(c: string): string {
  if (c.includes('(4) The agent has ALREADY told')) return c;
  return c.replace('STRICT EXCLUSIONS', ANNOUNCE_CLAUSE + 'STRICT EXCLUSIONS');
}

/** The plan prompts still say "connect you to our live onboarding specialist (+1229...)" in several places; unify on Sarah. */
const rewordPlanPrompt = (s: string) =>
  s
    .replace(/connect you right over to (our live onboarding(?:\/billing)? specialist|them)/g, (_m, who) =>
      who === 'them' ? 'bring in Sarah' : 'bring in Sarah from our billing team'
    )
    .replace(/(?:our )?live onboarding(?:\/billing| & billing)? specialist(?: now)?/g, 'Sarah from our billing team')
    .replace(/\s*\(\+12295226399\)/g, '')
    .replace(/Live Transfer node at \+12295226399/g, 'Billing (Sarah) node')
    .replace(/Direct Live Transfer/g, 'Handoff to Sarah');

function patchPlanNodes(workflow: any): string[] {
  const done: string[] = [];
  for (const id of PLAN_NODE_IDS) {
    const node = workflow.nodes?.[id];
    if (!node) continue;
    const marker = new RegExp(`${HS}[\\s\\S]*?${HE}\\n*`);
    const stripped = rewordPlanPrompt((node.additional_prompt || '').replace(marker, ''));
    node.additional_prompt = `${ANNOUNCE_BLOCK}\n\n${stripped}`;
    done.push(node.label);
  }
  return done;
}

function patchEdges(workflow: any): string[] {
  const done: string[] = [];
  for (const [id, edge] of Object.entries(workflow.edges || {}) as [string, any][]) {
    if (edge.target !== BILLING_NODE_ID || !edge.forward_condition) continue;
    const fc = edge.forward_condition;
    fc.label = fc.label ? reword(fc.label) : fc.label;
    fc.condition = fc.condition ? addAnnounceClause(reword(fc.condition)) : fc.condition;
    done.push(id);
  }
  return done;
}

function patchBasePrompt(conversationConfig: any): boolean {
  const p = conversationConfig.agent.prompt;
  const before: string = p.prompt || '';
  p.prompt = before.replace(
    /transition them directly to our live onboarding & billing specialist \(\+12295226399\)/g,
    'move them on to billing (the workflow handles the handoff; never announce a phone number)'
  );
  return p.prompt !== before;
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);
  const alex = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  if (!alex.ok) throw new Error(`Fetch failed (${alex.status}): ${alex.raw}`);
  const backup = path.join(os.tmpdir(), `alex_handoff_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(alex.data);
  console.log('Edges reworded:', patchEdges(workflow));
  console.log('Plan nodes announce billing:', patchPlanNodes(workflow));
  console.log('Base prompt sentence changed:', patchBasePrompt(conversationConfig));
  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');

  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched.');
}

main().catch((e) => { console.error(e); process.exit(1); });
