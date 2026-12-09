import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { parseScheduleRequest } from '@/lib/dateParser';
import { hasValidPhoneDigits } from '@/lib/shared';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { dispatchInngestFollowUpSchedule, recordFollowUpScheduled } from '@/lib/followUpHistory';
import { requestBillingResume } from '@/services/billing/billingState.service';
import { resolveCallbackLead } from './callbackLead.service';

export interface ScheduleCallbackInput {
  requestedTime: string;
  reason: string;
  authorName: string;
  authorPhone: string;
  callerId: string;
  conversationId: string;
  /** ElevenLabs `system__agent_id`: the agent that took this call, so the callback comes from the same one. */
  agentId: string;
}

export interface ScheduleCallbackResult {
  success: boolean;
  error?: string;
  scheduled_time?: string;
  is_relative?: boolean;
  delay_minutes?: number;
  message: string;
}

/** Reads the tool payload, tolerating the older field names agents have sent. */
export function parseScheduleCallbackBody(body: Record<string, any>): ScheduleCallbackInput {
  const pick = (...keys: string[]) => String(keys.map((k) => body[k]).find((v) => v) || '').trim();
  return {
    requestedTime: pick('requested_time', 'time', 'delay', 'userRequestedTime') || 'in 10 minutes',
    reason: pick('reason', 'busy_reason', 'context') || 'Caller was busy / requested callback',
    authorName: pick('author_name', 'name'),
    authorPhone: pick('author_phone', 'phone_number', 'phoneNumber'),
    callerId: pick('caller_id'),
    conversationId: pick('conversation_id'),
    agentId: pick('agent_id'),
  };
}

/** Live (Alex) credentials when the live agent scheduled it; otherwise the SMM (Emma) ones, as before. */
async function callbackCredentials(schedulingAgentId: string) {
  const [live, smm] = await Promise.all([
    getActiveChatToCallCredentials('live'),
    getActiveChatToCallCredentials('smm'),
  ]);
  return schedulingAgentId && schedulingAgentId === live.agentId ? live : smm;
}

function callbackFields(summary: string, reason: string, scheduleToken: string, parsed: any) {
  return {
    status: 'scheduled',
    callStatus: 'scheduled',
    lastCallOutcome: 'busy_hangup',
    activeScheduleToken: scheduleToken,
    preferredCallbackTime: parsed.scheduledIso || parsed.humanSummary,
    callDelayMinutes: parsed.delayMinutes || undefined,
    followUpStatus: 'callback_requested',
    followUpNotes: `Requested callback for ${summary}. Reason: ${reason}.`,
  };
}

/** Existing lead for this call, or a new one when the agent gave a real phone number for an unknown caller. */
async function findOrCreateLead(input: ScheduleCallbackInput) {
  const found = await resolveCallbackLead(input);
  if (found) return found.lead;
  if (!hasValidPhoneDigits(input.authorPhone)) return null;
  return Lead.create({ firstName: input.authorName || 'Author', phoneNumber: input.authorPhone });
}

/** Voice-agent tool `schedule_callback`: saves the requested callback on the lead and queues the timed call. */
export async function scheduleCallback(input: ScheduleCallbackInput): Promise<ScheduleCallbackResult> {
  await connectDB();
  const lead = await findOrCreateLead(input);
  if (!lead) {
    return {
      success: false,
      error: 'lead_not_found',
      message: 'Could not tell which author this callback is for. Ask the author for the best phone number to reach them, then call schedule_callback again with author_phone.',
    };
  }

  const parsed = await parseScheduleRequest(input.requestedTime, lead.phoneNumber || undefined);
  const scheduleToken = `cb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const [{ agentId, agentPhoneNumberId }, billingResume] = await Promise.all([
    callbackCredentials(input.agentId),
    requestBillingResume(lead._id),
  ]);
  const triggerSource = billingResume ? 'billing_callback' : 'in_call_schedule_callback';
  const summary = parsed.humanSummary;

  await Lead.updateOne(
    { _id: lead._id },
    {
      $set: {
        ...callbackFields(summary, input.reason, scheduleToken, parsed),
        context: `Scheduled callback: ${summary} (Reason: ${input.reason}). Previous topic: ${lead.bookTopic || 'Book project'}.`,
      },
    }
  );
  await queueCallback(lead, { scheduleToken, parsed, triggerSource, agentId, agentPhoneNumberId });

  return {
    success: true,
    scheduled_time: summary,
    is_relative: parsed.isRelative,
    delay_minutes: parsed.delayMinutes,
    message: `Callback scheduled for ${summary}. Let the author know warmly: "No problem at all! I've set a reminder to call you back ${summary}. Talk soon!"`,
  };
}

async function queueCallback(lead: any, o: { scheduleToken: string; parsed: any; triggerSource: string; agentId?: string; agentPhoneNumberId?: string }) {
  const leadId = lead._id.toString();
  await recordFollowUpScheduled({
    leadId,
    scheduleToken: o.scheduleToken,
    scheduledFor: o.parsed.scheduledIso,
    delayMinutes: o.parsed.delayMinutes,
    requestedTimeText: o.parsed.humanSummary,
    triggerSource: o.triggerSource,
  });
  await dispatchInngestFollowUpSchedule({
    leadId,
    sessionId: `in_call_sched_${Date.now()}`,
    phoneNumber: lead.phoneNumber,
    fullName: `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || 'Author',
    scheduledFor: o.parsed.scheduledIso,
    delayMinutes: o.parsed.delayMinutes,
    scheduleToken: o.scheduleToken,
    userRequestedTime: o.parsed.humanSummary,
    agentId: o.agentId,
    agentPhoneNumberId: o.agentPhoneNumberId,
    triggerSource: o.triggerSource,
  });
}
