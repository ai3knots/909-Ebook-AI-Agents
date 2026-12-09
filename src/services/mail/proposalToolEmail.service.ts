import {
  sendProposalEmailDirect,
  type ProposalPlanType,
} from '@/lib/sendProposalEmail';
import { deriveAdvisorNameFromAgentName } from '@/lib/leadContextBuilder';
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';

/** The voice agent's send_email tool body (plan roadmap / proposal email). */
export type ProposalToolBody = Record<string, any>;

export interface ProposalToolResult {
  success: boolean;
  refId?: string;
  message?: string;
  error?: string;
}

export function resolveTargetPlan(rawPlan?: string | null, subject?: string | null, message?: string | null): ProposalPlanType {
  const cleanPlan = (rawPlan || '').trim().toLowerCase();
  if (cleanPlan.includes('nation')) return 'nationwide';
  if (cleanPlan.includes('kick')) return 'kickstarter';
  if (cleanPlan.includes('global')) return 'global';

  // Plan omitted or 'all': use the subject/message only when it names exactly ONE plan.
  const hint = `${subject || ''} ${message || ''}`.toLowerCase();
  const found: ProposalPlanType[] = [];
  if (/\bnationwide\b/.test(hint)) found.push('nationwide');
  if (/\bkick\s*starter\b/.test(hint)) found.push('kickstarter');
  if (/\bglobal\s+(?:publishing|plan|roadmap|proposal|package)\b/.test(hint)) found.push('global');
  return found.length === 1 ? found[0] : 'all';
}

const isPlaceholderName = (n: string) => /^(there|author|unknown|visitor|inbound caller)$/i.test(n.trim());

/** Fills a missing client name / advisor from the CRM. Never throws. */
async function enrichFromCrm(to: string, clientName: string, advisorName?: string) {
  try {
    const [connectDB, { default: LeadModel }, { default: ChatLogModel }] = await Promise.all([
      import('@/lib/mongodb').then((m) => m.default),
      import('@/models/Lead'),
      import('@/models/ChatLog'),
    ]);
    await connectDB();
    const escaped = to.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const lead: any = await LeadModel.findOne({ email: { $regex: `^${escaped}$`, $options: 'i' } }).sort({ updatedAt: -1 }).lean();
    if (!lead) return { clientName, advisorName };
    const name = !clientName && lead.firstName && !isPlaceholderName(lead.firstName) ? lead.firstName.trim() : clientName;
    if (advisorName) return { clientName: name, advisorName };
    const chat: any = await ChatLogModel.findOne({ leadId: lead._id }).sort({ updatedAt: -1 }).lean();
    return { clientName: name, advisorName: chat?.rawWebhookPayload?.metadata?.advisorName || advisorName };
  } catch {
    return { clientName, advisorName };
  }
}

/** Live-chat advisor name and phone, when the tool did not pass them. */
async function resolveLiveAdvisor(advisorName?: string, phone?: string) {
  try {
    const [{ getNewLiveChatRuntimeConfig }, { getActiveChatToCallCredentials }] = await Promise.all([
      import('@/actions/newLiveChatHub.actions'),
      import('@/actions/chatToCallConfig.actions'),
    ]);
    const [runtimeCfg, liveCreds] = await Promise.all([
      getNewLiveChatRuntimeConfig().catch(() => null),
      getActiveChatToCallCredentials('live').catch(() => null),
    ]);
    const name = resolveLiveChatAdvisorName(
      advisorName || deriveAdvisorNameFromAgentName(liveCreds?.agentName || runtimeCfg?.voiceAgentName) || runtimeCfg?.advisorName
    );
    const rawPhone = liveCreds?.phoneNumber || runtimeCfg?.outboundPhoneNumber || '+14704878977';
    const digits = rawPhone.replace(/\D/g, '').slice(-10);
    const display = digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : rawPhone;
    return { advisorName: name, phone: phone || display };
  } catch {
    return { advisorName: resolveLiveChatAdvisorName(advisorName || LIVE_CHAT_ADVISOR.name), phone: phone || '(470) 487-8977' };
  }
}

/** Builds and sends the plan email exactly as the send_email tool asked. Used by the route and by the retry job. */
export async function deliverProposalToolEmail(body: ProposalToolBody): Promise<ProposalToolResult> {
  const { to, from, subject, message, name, price_visible = true, prices, plan = '', price, channel = 'live', discount_label, cc } = body;
  if (!to) return { success: false, message: 'Recipient email ("to") is required.', error: 'MISSING_TO' };

  const rawName = String(name || (typeof message === 'string' && message.match(/Dear\s+([^,]+)/i)?.[1]) || '').trim();
  let clientName = rawName && !isPlaceholderName(rawName) ? rawName : '';
  let advisorName = body.advisorName as string | undefined;
  let phone = body.phone as string | undefined;
  if (!clientName || !advisorName) ({ clientName, advisorName } = await enrichFromCrm(String(to), clientName, advisorName));

  const resolvedChannel = String(channel || 'live').toLowerCase() === 'social' ? 'social' : 'live';
  if (resolvedChannel === 'live' && (!advisorName || !phone)) ({ advisorName, phone } = await resolveLiveAdvisor(advisorName, phone));

  return sendProposalEmailDirect({
    to, from, subject, name: clientName, price_visible, prices, plan: resolveTargetPlan(plan, subject, message), price,
    channel: resolvedChannel, discount_label, cc, advisorName, phone,
  });
}
