/**
 * NEW single-persona billing agent (agent_2501...): Sarah is removed, Alex takes the payment himself
 * (asks PayPal or card, emails the secure link, tells the author what is in the email, checks payment),
 * and only a stuck author or a billing problem goes to the human billing line.
 * Touches ONLY the new agent. The shared tools it needs are created under NEW names, so the live agent
 * (agent_0001...) keeps working unchanged.
 * Usage: npx tsx scripts/sync_elevenlabs_alex_billing.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { applyBlock } from './lib/billingReturnBlocks';
import {
  ALEX_ANNOUNCE_BLOCK,
  ALEX_BILLING_PROMPT,
  ALEX_HUMAN_BLOCK,
  ALEX_RETURN_BLOCK,
  ALEX_SINGLE_CLOSE_BLOCK,
  SARAH_PHRASE_REWRITES,
} from './lib/alexBillingBlocks';

const NEW_AGENT_ID = 'agent_2501m8p8vdz2fd2baf5qne4teqmp';
const BILLING_NODE_ID = 'node_01kz8pf0sye9k9pmqaa8wm4vsk';
const HUMAN_NODE_ID = 'node_billing_human_handoff';
const HUMAN_EDGE_ID = 'edge_billing_to_human';
const OLD_STATUS_TOOL = 'tool_2901m8cbe2rgeyhae5x9x707jq5x'; // Processing Secure direct; left untouched for the live agent
const FORMS_NODE_ID = 'node_billing_send_forms';
const STATUS_TOOL_NAME = 'check_payment_status';
const STATUS_URL = 'https://ai.marketingandpublishinghousellc.com/api/tools/check-payment-status';
const SCHEDULE_CALLBACK_TOOL = 'tool_7901m5z8xcpfer6rh2zj9s1fsx3x';
const TOOL_SECRET_ID = '9gJWzpKdwQ7UiOUARRAu';
const FORMS_TOOL_NAME = 'send_onboarding_forms';
const LINK_TOOL_NAME = 'create_payment_link';
const LINK_URL = 'https://ai.marketingandpublishinghousellc.com/api/tools/create-invoice';
const DRY_RUN = process.argv.includes('--dry-run');

const TRACKS = [
  { node: 'node_01kz8nwhkyeqkb3qvqj5q1r6vr', edge: 'edge_01kz8pf0t0e8ss0vvq1k4b7z14', label: 'Publishing', match: 'service_track is "publishing", or is empty/unknown and the plan is a normal publishing plan' },
  { node: 'node_gw_plan_presentation', edge: 'edge_gw_plan_to_transfer', label: 'Ghostwriting', match: 'service_track is "ghostwriting" or the plan is a ghostwriting plan' },
  { node: 'node_ab_plan_presentation', edge: 'edge_ab_plan_to_transfer', label: 'Audiobook', match: 'service_track is "audiobook" or the plan is an audiobook plan' },
  { node: 'node_mkt_plan_presentation', edge: 'edge_mkt_plan_to_transfer', label: 'Marketing', match: 'service_track is "marketing" or the plan is a marketing bundle' },
];
const BACK_WHEN =
  'The author is NOT ready to pay right now, wants to think or hold off, or asks anything about what a plan includes, how the process works, timelines, rights, discounts or comparing plans. NEVER use this edge when the author is stuck on the payment, a tool failed, they dispute the amount, ask for a refund or a person, or want to give their card to a person.';
const HUMAN_CONDITION =
  'ONLY for a real billing problem or a stuck author: a billing tool failed or timed out, the pay-link email did not go out, a status check errors or cannot be read, the author insists they paid and two status checks in a row still show unpaid (a single unpaid result right after they say they paid is normal and is NOT a problem), the link will not open, the payment page shows an error, a payment is declined, the author is still stuck after two tries at the same step, is confused or upset, disputes the amount or asks for a refund, asks for a real person, wants to give their card to a person, or the agreed amount is unclear. NEVER use this edge when the author is simply not ready to pay or has questions about the plan: those go back to the plan discussion.';

function strParam(description: string, allowed: string[] | null = null) {
  return {
    type: 'string', description, enum: allowed, is_system_provided: false, dynamic_variable: '',
    allowed_values: null, allowed_values_dynamic_variable: '', constant_value: '', is_omitted: false,
  };
}

function paymentLinkToolConfig(template: any) {
  const cfg = structuredClone(template);
  cfg.name = LINK_TOOL_NAME;
  cfg.description =
    'Creates the invoice for the payment method the author chose (PayPal or card), emails the secure payment link, and returns email_summary describing exactly what the email contains. Call ONCE, only after the author chose a method and the amount and email are confirmed.';
  cfg.api_schema.url = LINK_URL;
  cfg.api_schema.request_headers = { 'X-Tool-Secret': { secret_id: TOOL_SECRET_ID } };
  cfg.assignments = [
    { source: 'response', dynamic_variable: 'pay_url', value_path: 'pay_url', sanitize: true, preserve_native_type: false },
    { source: 'response', dynamic_variable: 'share_token', value_path: 'share_token', sanitize: true, preserve_native_type: false },
  ];
  cfg.api_schema.request_body_schema = {
    description: 'Payment link payload', dynamic_variable: '', is_omitted: false, type: 'object',
    required: ['name', 'email', 'plan', 'amount', 'payment_choice'],
    properties: {
      name: strParam('Author full name'),
      email: strParam('Author email address, confirmed with the author'),
      phone: strParam('Author phone number if known'),
      plan: strParam('Plan name, for example "Nationwide Publishing Plan" (add " - Deposit" for a deposit)'),
      amount: strParam('The exact agreed amount in dollars, digits only, no currency symbol'),
      payment_choice: strParam('How the author chose to pay: paypal or card', ['paypal', 'card']),
      service_track: strParam('publishing, ghostwriting, audiobook or marketing'),
    },
  };
  return cfg;
}

async function ensurePaymentLinkTool(): Promise<string> {
  const list = await el('/v1/convai/tools');
  const tools: any[] = list.data?.tools || [];
  const forms = tools.find((t) => t?.tool_config?.name === FORMS_TOOL_NAME);
  if (!forms) throw new Error('send_onboarding_forms tool not found to use as a template.');
  const existing = tools.find((t) => t?.tool_config?.name === LINK_TOOL_NAME);
  if (DRY_RUN) return existing?.id || 'tool_DRY_RUN';
  const body = JSON.stringify({ tool_config: paymentLinkToolConfig(forms.tool_config) });
  const res = existing
    ? await el(`/v1/convai/tools/${existing.id}`, { method: 'PATCH', body })
    : await el('/v1/convai/tools', { method: 'POST', body });
  if (!res.ok) throw new Error(`create_payment_link upsert failed (${res.status}): ${res.raw}`);
  return existing?.id || res.data.id;
}

/** Our own status endpoint: real Processing Secure status, or the simulated customer for allowlisted test invoices. */
async function ensureStatusTool(): Promise<string> {
  const list = await el('/v1/convai/tools');
  const existing = (list.data?.tools || []).find((t: any) => t?.tool_config?.name === STATUS_TOOL_NAME);
  if (DRY_RUN) return existing?.id || 'tool_DRY_RUN';
  const template = await el(`/v1/convai/tools/${OLD_STATUS_TOOL}`);
  const cfg = structuredClone(template.data.tool_config);
  cfg.name = STATUS_TOOL_NAME;
  cfg.description =
    'Checks whether the invoice has been paid. Call with token = the share_token saved when the payment link was created (32-character hex, never the invoice number). Returns paid true or false.';
  cfg.api_schema.url = STATUS_URL;
  cfg.api_schema.request_headers = { 'X-Tool-Secret': { secret_id: TOOL_SECRET_ID } };
  const body = JSON.stringify({ tool_config: cfg });
  const res = existing
    ? await el(`/v1/convai/tools/${existing.id}`, { method: 'PATCH', body })
    : await el('/v1/convai/tools', { method: 'POST', body });
  if (!res.ok) throw new Error(`check_payment_status upsert failed (${res.status}): ${res.raw}`);
  return existing?.id || res.data.id;
}

const rewriteSarah =(text: string) => SARAH_PHRASE_REWRITES.reduce((t, [re, to]) => t.replace(re, to), text);

function patchBillingNode(workflow: any, linkToolId: string, statusToolId: string) {
  const node = workflow.nodes[BILLING_NODE_ID];
  node.label = 'Billing & Payment (Alex)';
  node.additional_prompt = ALEX_BILLING_PROMPT;
  node.additional_tool_ids = [linkToolId, statusToolId, SCHEDULE_CALLBACK_TOOL];
  node.conversation_config.tts.voice_id = null; // Alex's own voice, never a second persona
}

function patchPlanNodes(workflow: any) {
  for (const t of TRACKS) {
    const node = workflow.nodes[t.node];
    if (!node) continue;
    let prompt = String(node.additional_prompt || '');
    for (const b of [ALEX_ANNOUNCE_BLOCK, ALEX_SINGLE_CLOSE_BLOCK, ALEX_RETURN_BLOCK]) {
      if (prompt.includes(b.start)) prompt = applyBlock(prompt, b);
    }
    node.additional_prompt = rewriteSarah(prompt);
  }
  const forms = workflow.nodes[FORMS_NODE_ID];
  forms.additional_prompt = String(forms.additional_prompt).replace(
    'share_token (from create_invoice, or {{billing_share_token}} on a callback)',
    'share_token = {{share_token}} (the 32-character hex token saved when the payment link was created, NEVER the invoice number; on a callback use {{billing_share_token}})'
  );
  const human = workflow.nodes[HUMAN_NODE_ID];
  human.additional_prompt = rewriteSarah(applyBlock(human.additional_prompt, ALEX_HUMAN_BLOCK));
}

function patchEdges(workflow: any) {
  for (const edge of Object.values(workflow.edges) as any[]) {
    const fc = edge.forward_condition;
    if (fc?.label) fc.label = rewriteSarah(fc.label);
    if (fc?.condition) {
      fc.condition = rewriteSarah(fc.condition).replace(/check_invoice_status/g, STATUS_TOOL_NAME).replace(
        /\(4\) The agent has ALREADY told the caller, in its most recent message, that it is [^(]*\(the announcement[^)]*\)\./,
        '(4) The agent has ALREADY told the caller, in its most recent message, that it is setting up their payment now (that sentence must have been spoken before this move happens).'
      );
    }
  }
  for (const t of TRACKS) {
    const edge = workflow.edges[t.edge];
    if (!edge) continue;
    edge.backward_condition = {
      label: `Not ready to pay / plan questions -> back to the plan discussion (${t.label})`,
      exit_slot: { type: 'any' },
      type: 'llm',
      condition: `Use ONLY when ${t.match}. ${BACK_WHEN}`,
    };
  }
  const human = workflow.edges[HUMAN_EDGE_ID];
  human.forward_condition.label = 'Billing problem or stuck author -> human billing team';
  human.forward_condition.condition = HUMAN_CONDITION;
}

/** Every remaining mention of the old persona, so nothing is left behind silently. */
function findSarah(workflow: any): string[] {
  const out: string[] = [];
  const walk = (o: any, p: string) => {
    if (typeof o === 'string') {
      const m = o.match(/.{0,60}sarah.{0,60}/i);
      if (m) out.push(`${p}: ${m[0].replace(/\n/g, ' ')}`);
    } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, `${p}.${k}`);
  };
  walk(workflow, 'workflow');
  return out;
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'} | target agent ${NEW_AGENT_ID}`);
  const agent = await el(`/v1/convai/agents/${NEW_AGENT_ID}`);
  if (!agent.ok) throw new Error(`Fetch failed (${agent.status}): ${agent.raw}`);
  const backup = path.join(os.tmpdir(), `alex_new_agent_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(agent.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(agent.data);
  const linkToolId = await ensurePaymentLinkTool();
  console.log(`Tool ${LINK_TOOL_NAME}: ${linkToolId}`);
  const statusToolId = await ensureStatusTool();
  console.log(`Tool ${STATUS_TOOL_NAME}: ${statusToolId}`);
  patchBillingNode(workflow, linkToolId, statusToolId);
  patchPlanNodes(workflow);
  patchEdges(workflow);

  const left = findSarah(workflow);
  console.log(left.length ? `Sarah mentions left (${left.length}):\n${left.join('\n')}` : 'No Sarah mentions left in the workflow.');
  if (DRY_RUN) return console.log('Dry run complete. Nothing written to the agent.');
  if (left.length) throw new Error('Refusing to patch while Sarah mentions remain.');

  const res = await el(`/v1/convai/agents/${NEW_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  console.log('Patched the new agent.');
}

main().catch((e) => { console.error(e); process.exit(1); });
