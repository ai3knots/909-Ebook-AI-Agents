/**
 * Removes manager approval from Alex's plan nodes and replaces it with an instant "employee coupon" discount flow.
 * Idempotent (marker block), backs the agent up first. Usage: npx tsx scripts/sync_elevenlabs_discount_flow.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const MANAGER_TOOL_ID = 'tool_2201m2g5spbnfn7bm6k9jyv6qtvq'; // request_manager_discount_approval
const PLAN_NODE_IDS = [
  'node_01kz8nwhkyeqkb3qvqj5q1r6vr', // publishing
  'node_gw_plan_presentation',
  'node_ab_plan_presentation',
  'node_mkt_plan_presentation',
];
const DRY_RUN = process.argv.includes('--dry-run');
const START = '<!-- BEGIN:EMPLOYEE_COUPON -->';
const END = '<!-- END:EMPLOYEE_COUPON -->';

const COUPON_BLOCK = `${START}
# DISCOUNT HANDLING (MANDATORY - OVERRIDES ANY EARLIER MENTION OF MANAGER APPROVAL)
You handle every discount yourself, instantly. There is NO manager approval: never say "let me check with my manager", never put the author on hold, never wait for an approval, and never mention a manager approving anything.
Only when the author asks for a discount or objects to the price (never volunteer one), you MUST frame it as a personal favour using the words "employee coupon" (never call it a "courtesy discount", "promotion" or "special offer"), in your own warm words, for example: "Since you have asked, I can do you a favour. I am able to use an employee coupon, and I can apply it for you right now." Then state the courtesy price defined in this prompt for their plan, ONE price only, and say the percentage only if this prompt defines it for that plan.
Never invent a percentage, price, coupon code or number that is not defined in this prompt or in {{chat_pricing_continuity_note}}, and never read out a coupon code. If they push back again, move to the next tier defined in this prompt, or offer the installment option described there. Keep it natural, short and confident.
${END}`;

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const key = t.slice(0, i).trim();
    if (!process.env[key]) process.env[key] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}

async function el(endpoint: string, init?: RequestInit) {
  const res = await fetch(`https://api.elevenlabs.io${endpoint}`, {
    ...init,
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY!, 'Content-Type': 'application/json' },
  });
  const raw = await res.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }
  return { ok: res.ok, status: res.status, data, raw };
}

/** Rewrites every mention of the approval tool, then (re)places the coupon block at the top of the prompt. */
function patchPrompt(prompt: string): string {
  let p = prompt
    .replace(/Only after (they answer|they name an amount) may you use request_manager_discount_approval[^.]*\./g,
      'Never promise a price or number that is not defined in this prompt.')
    .replace(/`?request_manager_discount_approval`?/g, 'the employee-coupon courtesy rate');
  const block = new RegExp(`${START}[\\s\\S]*?${END}\\n*`);
  p = p.replace(block, '');
  return `${COUPON_BLOCK}\n\n${p}`;
}

function patchPlanNodes(workflow: any): string[] {
  const touched: string[] = [];
  for (const id of PLAN_NODE_IDS) {
    const node = workflow.nodes?.[id];
    if (!node) continue;
    node.additional_tool_ids = (node.additional_tool_ids || []).filter((t: string) => t !== MANAGER_TOOL_ID);
    node.additional_prompt = patchPrompt(node.additional_prompt || '');
    touched.push(`${node.label} (tools: ${node.additional_tool_ids.length})`);
  }
  return touched;
}

function stripExpandedTools(workflow: any) {
  for (const node of Object.values(workflow.nodes || {}) as any[]) {
    const p = node?.conversation_config?.agent?.prompt;
    if (p && 'tools' in p && Array.isArray(p.tool_ids)) delete p.tools;
  }
}

async function main() {
  loadEnvFile(path.resolve('.env.local'));
  loadEnvFile(path.resolve('.env'));
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY missing');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);

  const alex = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  if (!alex.ok) throw new Error(`Fetch failed (${alex.status}): ${alex.raw}`);
  const backup = path.join(os.tmpdir(), `alex_discount_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const workflow = structuredClone(alex.data.workflow);
  const conversationConfig = structuredClone(alex.data.conversation_config);
  if (Array.isArray(conversationConfig.agent?.prompt?.tool_ids)) delete conversationConfig.agent.prompt.tools;
  stripExpandedTools(workflow);
  console.log('Patched:', patchPlanNodes(workflow));
  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');

  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);

  const after = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  for (const id of PLAN_NODE_IDS) {
    const n = after.data.workflow.nodes[id];
    const leftovers = /request_manager_discount_approval/.test(n.additional_prompt) || n.additional_tool_ids.includes(MANAGER_TOOL_ID);
    console.log(`Verify ${n.label}: coupon block=${n.additional_prompt.includes(START)} | manager leftovers=${leftovers}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
