import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  BILLING_NODE_ID,
  FORMS_NODE_ID,
  BILLING_TO_FORMS_EDGE_ID,
  HUMAN_NODE_ID,
  BILLING_TO_HUMAN_EDGE_ID,
  FORMS_TO_HUMAN_EDGE_ID,
  buildBillingNode,
  buildFormsNode,
  buildHumanNode,
} from './elevenlabs_billing_nodes';

const ALEX_AGENT_ID = 'agent_0001m874ypfafdns6044cc6j63bg';
const SARAH_AGENT_ID = 'agent_9201m8cbb81xf5d8pp2yybjmdf3r';
const CREATE_INVOICE_TOOL = 'tool_8101m8cbd4txf8bac9175gddn2xz';
const CHECK_STATUS_TOOL = 'tool_2901m8cbe2rgeyhae5x9x707jq5x';
const SEND_EMAIL_TOOL = 'tool_5901m6pb4hq9fsrvat0ebrx14e37';
// Siren: the female voice already used by the Posivex Amelia / Sara agents (eleven_v3_conversational, same model as Alex).
const SARAH_VOICE_ID = 'eXpIbVcVbLo8ZJQDlDnl';
const PUBLISHING_PLAN_NODE_ID = 'node_01kz8nwhkyeqkb3qvqj5q1r6vr';
const ONE_EMAIL_START = '<!-- BEGIN:ONE_EMAIL_RULE -->';
const ONE_EMAIL_END = '<!-- END:ONE_EMAIL_RULE -->';
const ONE_EMAIL_RULE = `${ONE_EMAIL_START}
EMAIL TOOL RULE (MANDATORY): Email only with the send_email tool, at most ONCE per turn. NEVER call send_kickstarter_email, send_global_email or send_marketing_plans_all from this node, never call two email tools in the same turn, and never send the same email twice.
${ONE_EMAIL_END}`;
const TOOL_SECRET_ID = '9gJWzpKdwQ7UiOUARRAu';
const PS_SECRET_ID = 'kgyg64pLzsZahDcRrw0d'; // processing_secure_api_key
const PS_CREATE_URL = 'https://processing-secure.com/api/create-invoice';
const FORMS_TOOL_NAME = 'send_onboarding_forms';
const FORMS_URL = 'https://ai.marketingandpublishinghousellc.com/api/tools/send-onboarding-forms';
const DRY_RUN = process.argv.includes('--dry-run');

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

function strParam(description: string) {
  return {
    type: 'string', description, enum: null, is_system_provided: false, dynamic_variable: '',
    allowed_values: null, allowed_values_dynamic_variable: '', constant_value: '', is_omitted: false,
  };
}

function formsToolConfig(template: any) {
  const cfg = structuredClone(template);
  cfg.name = FORMS_TOOL_NAME;
  cfg.description =
    'Emails the client their onboarding forms. Call ONLY after payment is confirmed. Verifies payment live before sending.';
  cfg.assignments = [];
  cfg.api_schema.url = FORMS_URL;
  cfg.api_schema.request_headers = { 'X-Tool-Secret': { secret_id: TOOL_SECRET_ID } };
  cfg.api_schema.request_body_schema = {
    description: 'Onboarding forms payload', dynamic_variable: '', is_omitted: false, type: 'object',
    required: ['email', 'share_token', 'service_track'],
    properties: {
      name: strParam('Author full name'),
      email: strParam('Author email address'),
      share_token: strParam('Invoice share_token returned by create_invoice'),
      service_track: strParam('publishing, ghostwriting, audiobook or marketing'),
      is_childrens_book: strParam('"true" only if the book is a children or picture book, else "false"'),
    },
  };
  return cfg;
}

async function ensureFormsTool(template: any): Promise<string> {
  const list = await el('/v1/convai/tools');
  const existing = (list.data?.tools || []).find((t: any) => t?.tool_config?.name === FORMS_TOOL_NAME);
  const tool_config = formsToolConfig(template);
  if (DRY_RUN) return existing?.id || 'tool_DRY_RUN';
  const res = existing
    ? await el(`/v1/convai/tools/${existing.id}`, { method: 'PATCH', body: JSON.stringify({ tool_config }) })
    : await el('/v1/convai/tools', { method: 'POST', body: JSON.stringify({ tool_config }) });
  if (!res.ok) throw new Error(`Forms tool upsert failed (${res.status}): ${res.raw}`);
  return existing?.id || res.data.id;
}

function param(type: string, description: string, constant = '') {
  return {
    type, description: constant ? '' : description, enum: null, is_system_provided: false, dynamic_variable: '',
    allowed_values: null, allowed_values_dynamic_variable: '', constant_value: constant, is_omitted: false,
  };
}

/** Nested body exactly as the Processing Secure guide expects (currency/due_days/qty are fixed constants). */
function directInvoiceBodySchema() {
  const obj = (description: string, required: string[], properties: Record<string, any>) => ({
    description, dynamic_variable: '', is_omitted: false, type: 'object', required, properties,
  });
  return obj('Processing Secure create-invoice payload', ['client', 'invoice'], {
    client: obj('The client', ['name', 'email'], {
      name: param('string', 'Author full name'),
      email: param('string', 'Author email address, confirmed letter by letter'),
      phone: param('string', 'Author phone number if known'),
    }),
    invoice: obj('The invoice', ['items'], {
      currency: param('string', 'Currency', 'USD'),
      due_days: param('number', 'Days until due', '7'),
      items: {
        type: 'array', description: 'Exactly ONE line item', dynamic_variable: '', is_omitted: false,
        items: obj('Line item', ['description', 'rate'], {
          description: param('string', 'Plan name, e.g. "Nationwide Publishing Plan - Publishing Services"'),
          qty: param('number', 'Quantity', '1'),
          rate: param('number', 'The exact agreed price as plain digits, no currency symbol'),
        }),
      },
    }),
  });
}

/** create_invoice calls Processing Secure directly; PS itself emails the pay link to the client. */
async function fixCreateInvoiceTool(tool: any) {
  const cfg = structuredClone(tool);
  cfg.api_schema.url = PS_CREATE_URL;
  cfg.api_schema.request_headers = { 'X-Api-Key': { secret_id: PS_SECRET_ID } };
  cfg.api_schema.request_body_schema = directInvoiceBodySchema();
  cfg.assignments = [
    { source: 'response', dynamic_variable: 'pay_url', value_path: 'invoice.pay_url', sanitize: true, preserve_native_type: false },
    { source: 'response', dynamic_variable: 'share_token', value_path: 'invoice.share_token', sanitize: true, preserve_native_type: false },
  ];
  cfg.description =
    'Creates a Processing Secure invoice. Processing Secure emails the secure pay link to the client automatically. Call ONCE per call, with the exact agreed price.';
  if (DRY_RUN) return console.log('   [dry-run] would point create_invoice directly at Processing Secure');
  const res = await el(`/v1/convai/tools/${CREATE_INVOICE_TOOL}`, { method: 'PATCH', body: JSON.stringify({ tool_config: cfg }) });
  if (!res.ok) throw new Error(`create_invoice fix failed (${res.status}): ${res.raw}`);
}

function stripExpandedTools(workflow: any) {
  for (const node of Object.values(workflow.nodes || {}) as any[]) {
    const p = node?.conversation_config?.agent?.prompt;
    if (p && 'tools' in p && Array.isArray(p.tool_ids)) delete p.tools;
  }
}

/**
 * The agent-level transfer tool is inherited by EVERY node, and the plan nodes' prompts are full of
 * "transfer you" wording, so the model kept transferring from the wrong node. Remove it; the transfer
 * now lives ONLY in the dedicated Human Billing Handoff node, reached through a workflow edge.
 */
function removeAgentTransferTool(conversationConfig: any) {
  const tools = conversationConfig.agent?.prompt?.built_in_tools;
  // PATCH merges: an omitted key is left unchanged, so the tool must be set to an explicit null.
  if (tools) tools.transfer_to_number = null;
}

/** Idempotently inserts the one-email rule at the top of the publishing node prompt. */
function applyOneEmailRule(workflow: any) {
  const node = workflow.nodes[PUBLISHING_PLAN_NODE_ID];
  if (!node) return;
  const start = String(node.additional_prompt || '').indexOf(ONE_EMAIL_START);
  const end = String(node.additional_prompt || '').indexOf(ONE_EMAIL_END);
  const existing = String(node.additional_prompt || '');
  const rest = start >= 0 && end > start ? existing.slice(end + ONE_EMAIL_END.length).replace(/^\s+/, '') : existing;
  node.additional_prompt = ONE_EMAIL_RULE + '\n\n' + rest;
}

const OLD_TRANSFER_FAILED_EDGE_ID = 'edge_01kz8pyj1cemjsz6hetgz4hv30'; // was Billing -> Secure Commitment & Close

function llmEdge(source: string, target: string, label: string, condition: string) {
  return {
    source,
    target,
    forward_condition: { label, exit_slot: { type: 'any' }, type: 'llm', condition },
    backward_condition: null,
    reroutes: [],
  };
}

function applyWorkflow(workflow: any, sarahVoice: string, formsToolId: string) {
  // Keep any tools added later (schedule_callback, save_billing_state from sync_elevenlabs_billing_resume.ts).
  const existingTools: string[] = workflow.nodes[BILLING_NODE_ID]?.additional_tool_ids || [];
  const toolIds = Array.from(new Set([CREATE_INVOICE_TOOL, CHECK_STATUS_TOOL, ...existingTools.filter((t) => t !== SEND_EMAIL_TOOL)]));
  const billing = buildBillingNode(workflow.nodes[BILLING_NODE_ID], toolIds, sarahVoice);
  workflow.nodes[BILLING_NODE_ID] = { ...billing, edge_order: [BILLING_TO_FORMS_EDGE_ID, BILLING_TO_HUMAN_EDGE_ID] };
  workflow.nodes[FORMS_NODE_ID] = { ...buildFormsNode(formsToolId), edge_order: [FORMS_TO_HUMAN_EDGE_ID] };
  workflow.nodes[HUMAN_NODE_ID] = buildHumanNode(workflow.edges[OLD_TRANSFER_FAILED_EDGE_ID] ? [OLD_TRANSFER_FAILED_EDGE_ID] : []);

  workflow.edges[BILLING_TO_FORMS_EDGE_ID] = llmEdge(
    BILLING_NODE_ID, FORMS_NODE_ID, 'Payment confirmed -> send onboarding forms',
    'ONLY when check_invoice_status has returned paid:true in this node, confirming the payment was received'
  );
  workflow.edges[BILLING_TO_HUMAN_EDGE_ID] = llmEdge(
    BILLING_NODE_ID, HUMAN_NODE_ID, 'Any billing problem -> human colleague',
    'A billing tool failed or timed out, payment status is unclear, the author asks for a person, is confused, upset or disputes the amount, wants to pay by card, or the agreed amount is unclear'
  );
  workflow.edges[FORMS_TO_HUMAN_EDGE_ID] = llmEdge(
    FORMS_NODE_ID, HUMAN_NODE_ID, 'Forms could not be sent -> human colleague',
    'The onboarding forms tool failed or returned ok:false, or the author asks for a person'
  );
  // The old "transfer failed, wrap up" edge now hangs off the human node instead of billing.
  if (workflow.edges[OLD_TRANSFER_FAILED_EDGE_ID]) workflow.edges[OLD_TRANSFER_FAILED_EDGE_ID].source = HUMAN_NODE_ID;
}

async function patchSarahAgent() {
  const get = await el(`/v1/convai/agents/${SARAH_AGENT_ID}`);
  const p = get.data.conversation_config.agent.prompt;
  p.tool_ids = (p.tool_ids || []).filter((id: string) => id !== SEND_EMAIL_TOOL);
  p.prompt = p.prompt.replace(
    /3\. Call `send_email`[^\n]*\n/,
    '3. The secure link is emailed automatically by `create_invoice`. Tell them: "I just emailed your secure payment link. Please open it and let me know when you\'ve completed it."\n'
  );
  p.prompt = p.prompt.replace(
    /2\. Call `create_invoice`[^\n]*\n/,
    '2. Call `create_invoice` ONCE with client.name, client.email and invoice.items[0] (description = the plan name, rate = the exact agreed amount in plain digits).\n'
  );
  if (DRY_RUN) return console.log('   [dry-run] would drop send_email from standalone Sarah');
  const res = await el(`/v1/convai/agents/${SARAH_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({
      conversation_config: { tts: { voice_id: SARAH_VOICE_ID }, agent: { prompt: { prompt: p.prompt, tool_ids: p.tool_ids } } },
    }),
  });
  if (!res.ok) throw new Error(`Sarah patch failed (${res.status}): ${res.raw}`);
}

async function main() {
  loadEnvFile(path.resolve('.env.local'));
  loadEnvFile(path.resolve('.env'));
  if (!process.env.ELEVENLABS_API_KEY) throw new Error('ELEVENLABS_API_KEY missing');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no writes)' : 'LIVE'}`);

  const [alex, sarah, invoiceTool] = await Promise.all([
    el(`/v1/convai/agents/${ALEX_AGENT_ID}`),
    el(`/v1/convai/agents/${SARAH_AGENT_ID}`),
    el(`/v1/convai/tools/${CREATE_INVOICE_TOOL}`),
  ]);
  for (const r of [alex, sarah, invoiceTool]) if (!r.ok) throw new Error(`Fetch failed (${r.status}): ${r.raw}`);

  const backup = path.join(os.tmpdir(), `alex_workflow_backup_${Date.now()}.json`);
  fs.writeFileSync(backup, JSON.stringify(alex.data, null, 2), 'utf8');
  console.log(`1. Backup saved: ${backup}`);

  console.log('2. Tools...');
  await fixCreateInvoiceTool(invoiceTool.data.tool_config);
  const formsToolId = await ensureFormsTool(invoiceTool.data.tool_config);
  console.log(`   send_onboarding_forms = ${formsToolId}`);

  const workflow = structuredClone(alex.data.workflow);
  const conversationConfig = structuredClone(alex.data.conversation_config);
  if (Array.isArray(conversationConfig.agent?.prompt?.tool_ids)) delete conversationConfig.agent.prompt.tools;
  stripExpandedTools(workflow);
  removeAgentTransferTool(conversationConfig);
  applyOneEmailRule(workflow);
  applyWorkflow(workflow, SARAH_VOICE_ID, formsToolId);
  console.log(`3. Workflow: ${Object.keys(workflow.nodes).length} nodes, ${Object.keys(workflow.edges).length} edges`);

  if (DRY_RUN) return console.log('Dry run complete. Nothing written.');
  const res = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({ conversation_config: conversationConfig, workflow }),
  });
  if (!res.ok) throw new Error(`Alex PATCH failed (${res.status}): ${res.raw}`);
  await patchSarahAgent();

  const after = await el(`/v1/convai/agents/${ALEX_AGENT_ID}`);
  const n = after.data.workflow.nodes;
  console.log('4. Verify:', n[BILLING_NODE_ID]?.label, '|', n[FORMS_NODE_ID]?.label, '|', !!after.data.workflow.edges[BILLING_TO_FORMS_EDGE_ID]);
}

main().catch((e) => { console.error(e); process.exit(1); });
