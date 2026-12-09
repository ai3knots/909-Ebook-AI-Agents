import { createSystemNotification } from '@/lib/notifications';
import { getErrorMessage } from '@/lib/shared';
import { alreadyHandled, queueProposalRetry } from './emailOutbox.service';

/**
 * After every call: finds email tool calls that failed or were cancelled (e.g. "abandoned due to user input",
 * when the request may never have reached us) and makes sure the email still goes out.
 */
const RESEND_TOOL = 'send_email';
/** Email tools without a server-side resend: a failure raises a CRM alert so a person sends it. */
const ALERT_ONLY_TOOLS = ['send_ghostwriting_plan', 'send_marketing_plans_all', 'send_transfer_summary', 'send_onboarding_forms'];

interface FailedCall {
  tool: string;
  requestId: string;
  params: Record<string, any>;
  error: string;
}

const parseParams = (raw: unknown): Record<string, any> => {
  if (raw && typeof raw === 'object') return raw as Record<string, any>;
  try {
    return JSON.parse(String(raw || '{}'));
  } catch {
    return {};
  }
};

/** Email tool calls in the transcript that have no successful result. */
export function findFailedEmailCalls(transcript: any[]): FailedCall[] {
  const turns = Array.isArray(transcript) ? transcript : [];
  const results = new Map<string, any>();
  for (const t of turns) for (const r of t?.tool_results || []) results.set(r.request_id, r);
  const failed: FailedCall[] = [];
  for (const t of turns) {
    for (const c of t?.tool_calls || []) {
      if (c.tool_name !== RESEND_TOOL && !ALERT_ONLY_TOOLS.includes(c.tool_name)) continue;
      const r = results.get(c.request_id);
      const bodyFailed = /"success"\s*:\s*false|"ok"\s*:\s*false/.test(String(r?.result_value || ''));
      if (r && !r.is_error && !bodyFailed) continue;
      failed.push({ tool: c.tool_name, requestId: c.request_id, params: parseParams(c.params_as_json), error: String(r?.result_value || 'no result') });
    }
  }
  return failed;
}

async function handleFailedCall(call: FailedCall, conversationId: string, callStart: Date): Promise<void> {
  if (call.tool === RESEND_TOOL && call.params.to) {
    if (await alreadyHandled(call.params, callStart, ['sent', 'pending'])) return;
    await queueProposalRetry(call.params, call.error, 'post_call', { conversationId, dedupeKey: `post_call:${conversationId}:${call.requestId}` });
    return;
  }
  await createSystemNotification({
    type: 'system',
    severity: 'error',
    title: `Email from the call did not go out (${call.tool})`,
    message: `In conversation ${conversationId} the ${call.tool} tool failed: ${call.error.slice(0, 200)}. Recipient: ${call.params.to || call.params.email || 'unknown'}. Please send it by hand.`,
    dedupeKey: `email_tool_failed:${conversationId}:${call.requestId}`,
    metadata: { conversationId, tool: call.tool, params: call.params },
  });
}

/** Post-call hook. Never throws. */
export async function queueFailedEmailToolCalls(details: any, conversationId?: string): Promise<number> {
  try {
    if (!conversationId) return 0;
    const failed = findFailedEmailCalls(details?.transcript);
    const startSecs = Number(details?.metadata?.start_time_unix_secs || 0);
    const callStart = new Date(startSecs ? startSecs * 1000 : Date.now() - 2 * 60 * 60 * 1000);
    for (const call of failed) await handleFailedCall(call, conversationId, callStart);
    return failed.length;
  } catch (err) {
    console.warn('[emailToolScan] failed:', getErrorMessage(err));
    return 0;
  }
}
