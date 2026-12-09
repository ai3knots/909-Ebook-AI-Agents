/**
 * Billing memory + callback resume for Alex's workflow:
 *  - save_billing_state tool (Sarah records the invoice on the lead), schedule_callback gets an author_phone param
 *  - billing_* dynamic variable defaults
 *  - start edges: billing_entry == "billing" -> Billing (Sarah), "forms" -> Send Forms (Alex)
 *  - Billing node: long silence window, callback + state tools, refreshed prompt; Forms node prompt refreshed
 *  - Alex base prompt: PAYMENT STATE block (paid / forms sent => never re-sell, handle objections gracefully)
 * Idempotent, backs up first. Usage: npx tsx scripts/sync_elevenlabs_billing_resume.ts [--dry-run]
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { el, loadEnv, prepareAgentForPatch } from './lib/elevenlabs_api';
import { BILLING_NODE_ID, FORMS_NODE_ID, buildBillingNode, buildFormsNode } from './elevenlabs_billing_nodes';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const START_NODE_ID = 'start_node';
const ORIGINAL_START_EDGE_ID = 'edge_01kz8mgmd1en49zyxhj2dgm18t';
const START_TO_BILLING_EDGE_ID = 'edge_start_to_billing';
const START_TO_FORMS_EDGE_ID = 'edge_start_to_forms';
const SCHEDULE_CALLBACK_TOOL_ID = 'tool_7901m5z8xcpfer6rh2zj9s1fsx3x';
const FORMS_TOOL_NAME = 'send_onboarding_forms';
const STATE_TOOL_NAME = 'save_billing_state';
const STATE_URL = 'https://ai.marketingandpublishinghousellc.com/api/tools/billing-state';
const SARAH_VOICE_ID = 'eXpIbVcVbLo8ZJQDlDnl';
const DRY_RUN = process.argv.includes('--dry-run');
const BS = '<!-- BEGIN:BILLING_STATE -->';
const BE = '<!-- END:BILLING_STATE -->';

const PLACEHOLDERS: Record<string, string> = {
  billing_state: 'none',
  billing_entry: 'none',
  billing_share_token: '',
  billing_invoice_number: '',
  billing_amount: '',
  billing_plan: '',
  billing_note: 'No payment has been started with this author.',
};

const STATE_BLOCK = `${BS}
# PAYMENT STATE (MANDATORY)
Billing memory for this author: {{billing_note}}
- If it says PAYMENT COMPLETE or the forms were sent, the author is a PAYING CLIENT: never sell, quote prices, discount or ask for payment again. Treat every concern, doubt, delay or objection with warmth: acknowledge it, reassure them that their project is in motion, answer simply, and guide them to the next step (fill in the onboarding forms; the dedicated project manager will be in touch). Never argue and never be pushy.
- If they ask for a refund, a change of scope or a payment dispute, stay calm and kind, say you will make sure the right colleague follows up, and move to the human handoff.
- If it says PAYMENT PENDING, never create a second invoice; if they want to finish paying, say you will bring in Sarah from billing.
${BE}`;

function strParam(description: string) {
  return {
    type: 'string', description, enum: null, is_system_provided: false, dynamic_variable: '',
    allowed_values: null, allowed_values_dynamic_variable: '', constant_value: '', is_omitted: false,
  };
}

async function ensureStateTool(): Promise<string> {
  const list = await el('/v1/convai/tools');
  const tools: any[] = list.data?.tools || [];
  const forms = tools.find((t) => t?.tool_config?.name === FORMS_TOOL_NAME);
  if (!forms) throw new Error('send_onboarding_forms tool not found: run sync_elevenlabs_billing_nodes.ts first.');
  const cfg = structuredClone(forms.tool_config);
  cfg.name = STATE_TOOL_NAME;
  cfg.description = 'Silently records the created invoice on the author record so later calls remember the payment state. Call once right after create_invoice. Never mention it.';
  cfg.api_schema.url = STATE_URL;
  cfg.api_schema.request_body_schema = {
    description: 'Invoice to remember', dynamic_variable: '', is_omitted: false, type: 'object',
    required: ['share_token'],
    properties: {
      share_token: strParam('Invoice share_token returned by create_invoice'),
      invoice_number: strParam('Invoice number returned by create_invoice'),
      amount: strParam('Invoice amount in dollars, digits only'),
      plan: strParam('Plan name'),
      email: strParam('Author email on the invoice'),
      phone: strParam('Author phone number'),
      service_track: strParam('publishing, ghostwriting, audiobook or marketing'),
    },
  };
  const existing = tools.find((t) => t?.tool_config?.name === STATE_TOOL_NAME);
  if (DRY_RUN) return existing?.id || 'tool_DRY_RUN';
  const res = existing
    ? await el(`/v1/convai/tools/${existing.id}`, { method: 'PATCH', body: JSON.stringify({ tool_config: cfg }) })
    : await el('/v1/convai/tools', { method: 'POST', body: JSON.stringify({ tool_config: cfg }) });
  if (!res.ok) throw new Error(`save_billing_state upsert failed (${res.status}): ${res.raw}`);
  return existing?.id || res.data.id;
}

async function addPhoneParamToScheduleCallback() {
  const res = await el(`/v1/convai/tools/${SCHEDULE_CALLBACK_TOOL_ID}`);
  const cfg = res.data.tool_config;
  const props = cfg.api_schema.request_body_schema.properties;
  if (props.author_phone) return;
  props.author_phone = strParam('Phone number of the author to call back, if known.');
  if (DRY_RUN) return;
  const out = await el(`/v1/convai/tools/${SCHEDULE_CALLBACK_TOOL_ID}`, { method: 'PATCH', body: JSON.stringify({ tool_config: cfg }) });
  if (!out.ok) throw new Error(`schedule_callback patch failed (${out.status}): ${out.raw}`);
}

function entryEdge(target: string, value: string, label: string) {
  return {
    source: START_NODE_ID,
    target,
    forward_condition: {
      label,
      exit_slot: { type: 'any' },
      type: 'expression',
      expression: {
        type: 'eq_operator',
        left: { type: 'dynamic_variable', name: 'billing_entry' },
        right: { type: 'string_literal', value },
      },
    },
    backward_condition: null,
    reroutes: [],
  };
}

function applyStartEdges(workflow: any) {
  workflow.edges[START_TO_BILLING_EDGE_ID] = entryEdge(BILLING_NODE_ID, 'billing', 'Billing callback -> Billing (Sarah)');
  workflow.edges[START_TO_FORMS_EDGE_ID] = entryEdge(FORMS_NODE_ID, 'forms', 'Paid while away -> send onboarding forms');
  workflow.nodes[START_NODE_ID].edge_order = [START_TO_BILLING_EDGE_ID, START_TO_FORMS_EDGE_ID, ORIGINAL_START_EDGE_ID];
}

function applyNodes(workflow: any, stateToolId: string) {
  const billing = workflow.nodes[BILLING_NODE_ID];
  const tools = Array.from(new Set([...(billing.additional_tool_ids || []), SCHEDULE_CALLBACK_TOOL_ID, stateToolId]));
  workflow.nodes[BILLING_NODE_ID] = { ...buildBillingNode(billing, tools, SARAH_VOICE_ID), edge_order: billing.edge_order };
  const forms = workflow.nodes[FORMS_NODE_ID];
  workflow.nodes[FORMS_NODE_ID] = { ...buildFormsNode(forms.additional_tool_ids[0]), edge_order: forms.edge_order };
}

function applyBasePrompt(conversationConfig: any) {
  const p = conversationConfig.agent.prompt;
  const rest = String(p.prompt || '').replace(new RegExp(`${BS}[\\s\\S]*?${BE}\\n*`), '');
  p.prompt = `${STATE_BLOCK}\n\n${rest}`;
  const ph = conversationConfig.agent.dynamic_variables.dynamic_variable_placeholders;
  Object.assign(ph, PLACEHOLDERS);
}

async function main() {
  loadEnv();
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);
  const alex = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  if (!alex.ok) throw new Error(`Fetch failed (${alex.status}): ${alex.raw}`);
  const backup = path.join(os.tmpdir(), `alex_resume_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`Backup saved: ${backup}`);

  await addPhoneParamToScheduleCallback();
  const stateToolId = await ensureStateTool();
  console.log(`Tools ready: schedule_callback, save_billing_state=${stateToolId}`);

  const { workflow, conversationConfig } = prepareAgentForPatch(alex.data);
  applyNodes(workflow, stateToolId);
  applyStartEdges(workflow);
  applyBasePrompt(conversationConfig);
  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');

  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`PATCH failed (${res.status}): ${res.raw}`);
  const after = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  const n = after.data.workflow.nodes[BILLING_NODE_ID];
  console.log('Verify: start edges', after.data.workflow.nodes[START_NODE_ID].edge_order);
  console.log('Verify: billing turn_timeout', n.conversation_config?.turn?.turn_timeout, '| tools', n.additional_tool_ids);
}

main().catch((e) => { console.error(e); process.exit(1); });
