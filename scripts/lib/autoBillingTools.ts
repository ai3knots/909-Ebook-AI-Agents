/**
 * ElevenLabs webhook tools for the automated billing agent. Created under NEW names so the tools shared with
 * other agents are never changed.
 */
import { PAYMENT_METHODS } from '../../src/lib/paymentMethodsConfig';
import { el } from './elevenlabs_api';

const BASE_URL = 'https://ai.marketingandpublishinghousellc.com/api/tools';
const TOOL_SECRET_ID = '9gJWzpKdwQ7UiOUARRAu';
const TEMPLATE_TOOL_NAME = 'send_onboarding_forms';

export const OPTIONS_TOOL_NAME = 'get_payment_options';
export const LINK_TOOL_NAME = 'create_invoice_link';

function strParam(description: string, allowed: string[] | null = null) {
  return {
    type: 'string', description, enum: allowed, is_system_provided: false, dynamic_variable: '',
    allowed_values: null, allowed_values_dynamic_variable: '', constant_value: '', is_omitted: false,
  };
}

function webhook(template: any, name: string, description: string, path: string, required: string[], properties: Record<string, any>) {
  const cfg = structuredClone(template);
  cfg.name = name;
  cfg.description = description;
  cfg.assignments = [];
  cfg.api_schema.url = `${BASE_URL}/${path}`;
  cfg.api_schema.request_headers = { 'X-Tool-Secret': { secret_id: TOOL_SECRET_ID } };
  cfg.api_schema.request_body_schema = { description: `${name} payload`, dynamic_variable: '', is_omitted: false, type: 'object', required, properties };
  return cfg;
}

function optionsTool(template: any) {
  return webhook(
    template, OPTIONS_TOOL_NAME,
    'Returns which payment methods to offer for this amount, in order: first_offer, second_offer, third_offer and only_if_asked. Call once the total is confirmed, before naming any payment method.',
    'payment-options', ['amount'],
    { amount: strParam('The confirmed total in dollars, digits only') }
  );
}

function linkTool(template: any) {
  const cfg = webhook(
    template, LINK_TOOL_NAME,
    'Creates the invoice for the payment method the author chose, emails the secure payment link, and returns email_summary describing exactly what the email contains. Call only after the method, amount and email are confirmed.',
    'create-invoice', ['name', 'email', 'plan', 'amount', 'payment_choice'],
    {
      name: strParam('Author full name'),
      email: strParam('Author email address, confirmed with the author'),
      phone: strParam('Author phone number if known'),
      plan: strParam('Agreed plan name, for example "Nationwide Publishing Plan"'),
      amount: strParam('The amount to pay today in dollars, digits only (the full agreed price, or the part payment)'),
      total_amount: strParam('Only for a part payment: the full agreed price in dollars, digits only'),
      payment_choice: strParam('The method the author chose', [...PAYMENT_METHODS]),
      service_track: strParam('publishing, ghostwriting, audiobook or marketing'),
      require_options: { ...strParam(''), constant_value: 'true' },
    }
  );
  cfg.interruption_mode = 'disable_during_tool'; // the caller speaking must not cancel it
  cfg.assignments = ['pay_url', 'share_token'].map((v) => ({ source: 'response', dynamic_variable: v, value_path: v, sanitize: true, preserve_native_type: false }));
  return cfg;
}

async function upsert(existing: any, cfg: any, dryRun: boolean): Promise<string> {
  if (dryRun) return existing?.id || `tool_DRY_RUN_${cfg.name}`;
  const body = JSON.stringify({ tool_config: cfg });
  const res = existing
    ? await el(`/v1/convai/tools/${existing.id}`, { method: 'PATCH', body })
    : await el('/v1/convai/tools', { method: 'POST', body });
  if (!res.ok) throw new Error(`${cfg.name} upsert failed (${res.status}): ${res.raw}`);
  return existing?.id || res.data.id;
}

/**
 * A sanitized assignment also removes the value from what the LLM reads. The payment status must stay visible:
 * the prompt and the forms edge both wait for paid:true. (Shared tool: only this visibility flag changes.)
 */
async function showPaymentStatus(tool: any, dryRun: boolean) {
  const cfg = structuredClone(tool.tool_config);
  cfg.assignments = (cfg.assignments || []).map((a: any) => ({ ...a, sanitize: false }));
  cfg.interruption_mode = 'disable_during_tool'; // the caller speaking must not cancel it
  await upsert(tool, cfg, dryRun);
}

export async function ensureAutoBillingTools(dryRun: boolean) {
  const list = await el('/v1/convai/tools');
  const tools: any[] = list.data?.tools || [];
  const byName = (name: string) => tools.find((t) => t?.tool_config?.name === name);
  const template = byName(TEMPLATE_TOOL_NAME);
  const status = byName('check_payment_status');
  if (!template || !status) throw new Error('send_onboarding_forms / check_payment_status tools not found.');
  await showPaymentStatus(status, dryRun);
  return {
    options: await upsert(byName(OPTIONS_TOOL_NAME), optionsTool(template.tool_config), dryRun),
    link: await upsert(byName(LINK_TOOL_NAME), linkTool(template.tool_config), dryRun),
    status: status.id as string,
    forms: template.id as string,
  };
}
