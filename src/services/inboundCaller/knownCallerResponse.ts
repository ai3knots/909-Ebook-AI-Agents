import { NextResponse } from 'next/server';
import CallLog from '@/models/CallLog';
import ChatLogModel from '@/models/ChatLog';
import { aggregateChatContext } from '@/lib/chatToCall';
import { unifyTranscriptAdvisorName } from '@/lib/leadContextBuilder';
import { getBillingDynamicVars, type BillingDynamicVars } from '@/services/billing/billingState.service';
import { channelPricingVars, initiationResponse } from './newCallerResponse';
import type { InboundEndpoint } from './inboundEndpoint.service';
import {
  buildCallerContext,
  buildReturningGreeting,
  resolveCallerNames,
  resolveTopicAndStage,
  resolveTranscript,
  summarizeRecentCalls,
} from './knownCallerContext';

const LIVE_SOURCE = /live chat|ppc|website/i;

/** Session-pinned advisor when this call reached the same agent the chat used; otherwise the channel advisor. */
function pickAdvisor(linkedChat: any, agentId: string, isLive: boolean, endpoint: InboundEndpoint): string {
  const meta = linkedChat?.rawWebhookPayload?.metadata;
  if (meta?.advisorName && (!agentId || !meta.voiceAgentId || agentId === meta.voiceAgentId)) return meta.advisorName;
  return isLive ? endpoint.liveAdvisorName : endpoint.smmAdvisorName;
}

/** Dynamic variables for a caller who already exists in the CRM: their chat, calls, plan and billing state. */
export async function buildKnownCallerResponse(
  lead: any,
  callerPhone: string,
  agentId: string,
  endpoint: InboundEndpoint
): Promise<NextResponse> {
  const [callLogs, linkedChat] = await Promise.all([
    CallLog.find({ leadId: lead._id }).sort({ createdAt: -1 }).limit(5).lean(),
    ChatLogModel.findOne({ leadId: lead._id }).sort({ updatedAt: -1 }).lean() as Promise<any>,
  ]);
  const isLive =
    endpoint.isLiveEndpoint ||
    linkedChat?.chatType === 'Live' ||
    linkedChat?.platform === 'web' ||
    LIVE_SOURCE.test(lead.leadSource || '');
  const advisor = pickAdvisor(linkedChat, agentId, isLive, endpoint);
  const { friendlyName, fullName } = resolveCallerNames(lead);

  const [aggregated, billingVars] = await Promise.all([
    aggregateChatContext(linkedChat?.senderPsid, {
      leadId: lead._id.toString(),
      channel: isLive ? 'live' : 'smm',
      author_name: `${lead.firstName || ''} ${lead.lastName || ''}`.trim(),
      author_phone: lead.phoneNumber,
      author_email: lead.email,
      book_topic: lead.bookTopic,
      writing_stage: lead.writingStage,
      advisorName: advisor,
      advisorPersona: advisor.toLowerCase() === 'alex' ? 'alex' : 'emma',
    }).catch(() => null) as Promise<any>,
    getBillingDynamicVars(lead, true),
  ]);

  const { topic, stage } = resolveTopicAndStage(lead, aggregated);
  const transcript = resolveTranscript(lead, linkedChat, aggregated, fullName, advisor);
  const ctx = buildCallerContext({ lead, linkedChat, callLogs, fullName, advisor, topic, stage, transcript });
  const greeting = buildReturningGreeting(friendlyName, topic, advisor);
  const vars = buildKnownCallerVars({
    lead, linkedChat, callLogs, aggregated, billingVars, ctx, callerPhone,
    isLive, advisor, friendlyName, topic, stage, transcript, greeting,
  });
  console.log(
    `✅ [lookup-caller] Matched Lead ${lead._id} (${friendlyName}) | channel=${vars.channel} | stage=${vars.last_completed_stage} | discount=${vars.discount_given_in_chat} | topic="${topic}"`
  );
  return initiationResponse(vars, greeting);
}

function buildKnownCallerVars(p: {
  lead: any; linkedChat: any; callLogs: any[]; aggregated: any; billingVars: BillingDynamicVars;
  ctx: ReturnType<typeof buildCallerContext>; callerPhone: string; isLive: boolean; advisor: string;
  friendlyName: string; topic: string; stage: string; transcript: string; greeting: string;
}): Record<string, string> {
  const { lead, linkedChat, aggregated, ctx, isLive, advisor, transcript } = p;
  const lastSummary =
    lead.callSummary || lead.lastCallSummary || linkedChat?.chatSummary || aggregated?.context?.chat_summary || 'No previous summary available.';
  const lastStage =
    lead.lastCompletedStage && lead.lastCompletedStage !== 'no_interaction'
      ? lead.lastCompletedStage
      : transcript ? 'chat_handoff' : 'no_interaction';
  const ac = aggregated?.context || {};
  const leadObj = typeof lead.toObject === 'function' ? lead.toObject() : lead;

  return {
    found: 'true',
    call_direction: 'inbound',
    advisor_name: advisor,
    author_name: p.friendlyName,
    author_phone: lead.phoneNumber || p.callerPhone,
    author_email: lead.email || ac.author_email || 'Not provided',
    book_topic: p.topic,
    writing_stage: p.stage,
    recommended_package: ac.recommended_package || '',
    last_user_message: ac.last_user_message || '',
    chat_summary: unifyTranscriptAdvisorName(linkedChat?.chatSummary || ac.chat_summary || lastSummary, advisor),
    full_chat_transcript: transcript || 'No prior chat log recorded.',
    chat_history: transcript || 'No prior chat log recorded.',
    opening_greeting: p.greeting,
    chat_pricing_continuity_note:
      ac.chat_pricing_continuity_note ||
      (isLive
        ? 'No special discount was quoted prior to this call. Present standard Live Chat rates: Kickstarter $699, Nationwide $999, Global $1,799.'
        : 'Standard SMM rates apply.'),
    discount_given_in_chat: ac.discount_given_in_chat || 'false',
    quoted_plan_price: ac.quoted_plan_price || '',
    quoted_plan_name: ac.quoted_plan_name || '',
    company: lead.company || 'Marketing And Publishing House LLC',
    last_completed_stage: lastStage,
    last_outcome: lead.lastCallOutcome || 'no_interaction',
    last_summary: unifyTranscriptAdvisorName(lastSummary, advisor),
    context: ctx.fullContext,
    unified_context: ctx.awareness || 'No prior cross-channel activity recorded.',
    last_email_subject: lead.lastEmailSubject || 'None sent yet',
    human_agent_notes: ctx.agentNotes || 'None',
    agent_instructions: ctx.agentNotes || 'None',
    recent_calls_context: summarizeRecentCalls(p.callLogs),
    ...channelPricingVars(isLive),
    business_context: JSON.stringify({ ...leadObj, context: ctx.fullContext }),
    ...p.billingVars,
    billing_entry: 'none',
  };
}
