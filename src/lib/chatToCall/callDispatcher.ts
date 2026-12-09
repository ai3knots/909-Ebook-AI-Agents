import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import { triggerOutboundCall } from '@/lib/elevenlabs';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { buildLeadConversationContext, formatAgentNotesBlock } from '@/lib/leadContextBuilder';
import { buildAvailableLeadContextBlock } from '@/lib/callGreetingBuilder';
import { aggregateChatContext } from './contextAggregator';
import { brandCallBlockReason } from './brandCallGuard';
import { ChatToCallContext, InitiateChatToCallParams } from './types';

async function checkDuplicateDialCooldown(
  phoneToCall: string,
  params: InitiateChatToCallParams
): Promise<string | null> {
  const isExplicitRedial = Boolean(
    (params.callReason && /\b(again|retry|redial|missed|try again)\b/i.test(params.callReason)) ||
      (params.triggerSource && /\b(retry|redial)\b/i.test(params.triggerSource))
  );

  const recentCall = await CallLogModel.findOne({
    confirmedPhone: phoneToCall,
    callStatus: { $in: ['initiated', 'in_progress', 'completed'] },
    createdAt: { $gte: new Date(Date.now() - 90 * 1000) },
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!recentCall) return null;

  const priorFailedOrEnded =
    recentCall.callStatus === 'failed' ||
    ['no_answer', 'busy', 'busy_hangup', 'voicemail'].includes(recentCall.callOutcome || '') ||
    (typeof recentCall.callDurationSecs === 'number' &&
      recentCall.callDurationSecs <= 12 &&
      recentCall.createdAt < new Date(Date.now() - 10 * 1000));

  if (!isExplicitRedial && !priorFailedOrEnded) {
    return `A call to ${phoneToCall} was already dialed within the last 90 seconds. Please allow a moment for the phone to connect.`;
  }
  return null;
}

async function handleFailedDial(params: {
  targetLeadId?: string;
  chatLogId?: string;
  sessionId?: string;
  clientIp?: string;
  phoneToCall: string;
  isLive: boolean;
  context: ChatToCallContext;
  callResult: any;
}) {
  const { targetLeadId, chatLogId, sessionId, clientIp, phoneToCall, isLive, context, callResult } = params;
  if (!targetLeadId) return;

  const diag = callResult?.diagnosis;
  const [, failedCallLog] = await Promise.all([
    LeadModel.findByIdAndUpdate(targetLeadId, {
      $set: {
        callStatus: 'failed',
        lastCallOutcome: 'dial_failed',
        callErrorReason: callResult.error,
        lastCallSummary: `Live outbound call initiation failed: ${callResult.error}`,
      },
    }),
    CallLogModel.create({
      leadId: targetLeadId,
      sessionId,
      ip: clientIp,
      callStatus: 'failed',
      callOutcome: 'failed',
      callErrorReason: callResult.error,
      sipCode: diag?.sipCode ?? callResult?.sipCode ?? undefined,
      dialDurationMs: callResult?.dialDurationMs ?? undefined,
      failureCategory: diag?.category ?? undefined,
      failureVerdict: diag?.verdict ?? undefined,
      recommendedAction: diag?.recommendedAction ?? undefined,
      confirmedPhone: phoneToCall,
      confirmedEmail: context.author_email !== 'Not provided' ? context.author_email : undefined,
      bookTopic: context.book_topic,
      writingStage: context.writing_stage,
      servicesDiscussed: context.recommended_package,
      callSummary: `Live outbound call initiation failed: ${callResult.error}`,
    }),
  ]);

  await Promise.allSettled([
    (async () => {
      const { createSystemNotification } = await import('@/lib/notifications');
      await createSystemNotification({
        type: 'call_failed',
        severity: 'error',
        title: `Live Chat Call Failed — ${context.author_name || 'Author'}`,
        message: `Immediate call attempt to ${phoneToCall} failed: ${callResult.error}`,
        leadId: targetLeadId.toString(),
        callLogId: failedCallLog._id.toString(),
        chatId: chatLogId ? chatLogId.toString() : undefined,
        linkUrl: `/leads/${targetLeadId}`,
        metadata: { phoneNumber: phoneToCall, errorReason: callResult.error },
        dedupeKey: `call_failed_${failedCallLog._id}`,
      });
      const { scheduleFailedCallAutoRetry } = await import('@/lib/callRetryScheduler');
      await scheduleFailedCallAutoRetry({
        leadId: targetLeadId.toString(),
        callLogId: failedCallLog._id.toString(),
        failureReason: callResult.error || 'Live outbound call initiation failed',
        isLiveChannel: isLive,
        triggerSource: 'failed_call_3h_retry',
      });
    })(),
    (async () => {
      const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
      await generateLeadContextEmailDraft(targetLeadId.toString(), {
        mode: 'auto',
        triggerSource: 'post_call_trigger',
        autoDispatchIfAllowed: true,
        callLogId: failedCallLog._id.toString(),
      });
    })(),
  ]);
}

async function buildUnifiedCallContext(opts: {
  aggregated: Awaited<ReturnType<typeof aggregateChatContext>>;
  params: InitiateChatToCallParams;
  context: ChatToCallContext;
  activeAdvisor: string;
  isLive: boolean;
}) {
  const { aggregated, params, context, activeAdvisor, isLive } = opts;
  let resolvedAgentNotes = aggregated.lead?.agentNotes || [];
  if ((!resolvedAgentNotes || resolvedAgentNotes.length === 0) && params.leadId) {
    const leadDoc = await LeadModel.findById(params.leadId).select('agentNotes').lean().catch(() => null);
    if (leadDoc?.agentNotes) resolvedAgentNotes = leadDoc.agentNotes;
  }

  const humanAgentNotesBlock = formatAgentNotesBlock(resolvedAgentNotes);
  const hasFreshSessionMessages = Boolean(aggregated.chatLog?.messages?.length);
  const rawFullContext = buildLeadConversationContext({
    messages: aggregated.chatLog?.messages || [],
    authorName: context.author_name,
    advisorName: activeAdvisor,
    objectiveNote:
      params.callReason ||
      context.objective_note ||
      buildAvailableLeadContextBlock(aggregated.lead) ||
      `Author requested call via ${isLive ? 'website' : 'chat'} regarding ${context.book_topic} (${context.writing_stage})`,
    existingContext: aggregated.lead?.context,
    fallbackTranscript: hasFreshSessionMessages ? context.full_chat_transcript : undefined,
    replaceExistingNote: hasFreshSessionMessages,
    agentNotes: resolvedAgentNotes,
  });

  let unifiedAwareness = '';
  if (aggregated.lead) {
    try {
      const recentCalls = await CallLogModel.find({ leadId: aggregated.lead._id }).sort({ createdAt: -1 }).limit(3).lean();
      const { formatUnifiedLeadAwarenessBlock } = await import('@/lib/unifiedLeadContext');
      unifiedAwareness = formatUnifiedLeadAwarenessBlock({
        lead: aggregated.lead,
        chats: aggregated.chatLog ? [aggregated.chatLog] : [],
        callLogs: recentCalls,
      });
    } catch {}
  }

  return {
    fullConversationContext: unifiedAwareness ? `${rawFullContext}\n${unifiedAwareness}` : rawFullContext,
    unifiedAwareness,
    humanAgentNotesBlock,
    hasFreshSessionMessages,
  };
}

async function upsertLeadForOutboundCall(opts: {
  existingLeadId?: string;
  phoneToCall: string;
  context: ChatToCallContext;
  fullConversationContext: string;
  isLive: boolean;
}): Promise<string> {
  const { existingLeadId, phoneToCall, context, fullConversationContext, isLive } = opts;
  if (existingLeadId) {
    await LeadModel.findByIdAndUpdate(existingLeadId, {
      $set: {
        context: fullConversationContext,
        callStatus: 'initiated',
        lastCalledAt: new Date(),
        status: 'contacted',
      },
    });
    return existingLeadId;
  }

  const names = context.author_name.split(' ');
  const newLead = await LeadModel.create({
    firstName: names[0] || 'Author',
    lastName: names.slice(1).join(' ') || '',
    phoneNumber: phoneToCall,
    email: context.author_email !== 'Not provided' ? context.author_email : undefined,
    bookTopic: context.book_topic,
    writingStage: context.writing_stage.toLowerCase().replace(/\s+/g, '_'),
    context: fullConversationContext,
    status: 'contacted',
    callStatus: 'initiated',
    leadSource: isLive ? 'Website Live Chat (New Flow)' : 'Social Media Messenger',
    // A brand-new website lead from chat-to-call came from Alex, so Alex was the live widget.
    ...(isLive ? { ppcOrigin: 'bot_ppc', widgetModeAtCapture: 'ai' } : {}),
  });
  return newLead._id.toString();
}

function buildOutboundDynamicVariables(opts: {
  params: InitiateChatToCallParams;
  aggregated: Awaited<ReturnType<typeof aggregateChatContext>>;
  context: ChatToCallContext;
  activeAdvisor: string;
  isLive: boolean;
  fullConversationContext: string;
  unifiedAwareness: string;
  humanAgentNotesBlock: string;
  hasFreshSessionMessages: boolean;
}): Record<string, string> {
  const {
    params,
    aggregated,
    context,
    activeAdvisor,
    isLive,
    fullConversationContext,
    unifiedAwareness,
    humanAgentNotesBlock,
    hasFreshSessionMessages,
  } = opts;

  const isNonPublishingTrack = !!context.service_track && context.service_track !== 'publishing';

  return {
    advisor_name: activeAdvisor,
    author_name: context.author_name,
    author_phone: context.author_phone,
    author_email: context.author_email,
    book_topic: context.book_topic,
    writing_stage: context.writing_stage,
    service_track: context.service_track || 'publishing',
    chat_summary: context.chat_summary,
    recommended_package: context.recommended_package,
    lead_source: context.lead_source || (isLive ? 'Website Live Chat (PPC)' : 'Social Media Messenger'),
    lead_origin_type: context.lead_origin_type || (isLive ? 'website_live_chat' : 'smm_chat'),
    has_prior_chat: context.has_prior_chat || (hasFreshSessionMessages ? 'true' : 'false'),
    signup_form_message: context.signup_form_message || '',
    signup_form_name: context.signup_form_name || '',
    last_user_message: context.last_user_message,
    full_chat_transcript: context.full_chat_transcript,
    chat_history: context.chat_history,
    opening_greeting: context.opening_greeting,
    call_direction: 'outbound',
    found: 'true',
    company: 'Marketing And Publishing House LLC',
    last_completed_stage: context.last_completed_stage || 'chat_handoff',
    last_summary: context.chat_summary,
    context: fullConversationContext,
    unified_context: unifiedAwareness || 'No prior cross-channel activity recorded.',
    last_email_subject: (aggregated.lead as any)?.lastEmailSubject || 'None sent yet',
    human_agent_notes: humanAgentNotesBlock || 'None',
    agent_instructions: humanAgentNotesBlock || 'None',
    recent_calls_context:
      context.recent_calls_context ||
      (isLive
        ? 'Initial outbound follow-up immediately from website live chat session.'
        : 'Initial outbound follow-up from social media messenger chat session.'),
    kickstarter_price: isLive ? '$699' : '$199',
    nationwide_price: isLive ? '$999' : '$399',
    global_price: isLive ? '$1,799' : '$599',
    ballpark_min: isLive ? '$399' : '$199',
    ballpark_pricing: isLive
      ? 'Flexible publishing plans begin from $399 and range up to $2,999 depending on the level of services and scope needed.'
      : 'Flexible publishing plans begin from $199 and go up as per your need.',
    channel: isLive ? 'live' : 'smm',
    session_id: params.sessionId || '',
    chat_session_id: params.sessionId || '',
    chat_log_id: aggregated.chatLogId || '',
    chat_pricing_continuity_note: context.chat_pricing_continuity_note || '',
    discount_given_in_chat: context.discount_given_in_chat || 'false',
    // Only publishing leads get a default plan; ghostwriting/audiobook/marketing must never hear a phantom Nationwide quote.
    quoted_plan_price: context.quoted_plan_price || (isNonPublishingTrack ? '' : isLive ? '$999' : '$299'),
    quoted_plan_name: context.quoted_plan_name || (isNonPublishingTrack ? '' : 'Nationwide Publishing Plan'),
    kickstarter_discount_price: isLive ? '$559' : '$159',
    nationwide_discount_price: isLive ? '$799' : '$299',
    global_discount_price: isLive ? '$1,439' : '$499',
    ...(params.customDynamicVariables || {}),
  };
}

async function resolveAgentCredentials(params: InitiateChatToCallParams, isLive: boolean) {
  let targetAgentId = params.agentId;
  let targetPhoneNumberId = params.agentPhoneNumberId;
  if (!targetAgentId || !targetPhoneNumberId) {
    const activeCreds = await getActiveChatToCallCredentials(isLive ? 'live' : 'smm');
    targetAgentId = targetAgentId || activeCreds.agentId;
    targetPhoneNumberId = targetPhoneNumberId || activeCreds.agentPhoneNumberId;
  }
  return { targetAgentId, targetPhoneNumberId };
}

async function recordSuccessfulDial(opts: {
  targetLeadId: string;
  chatLogId?: string;
  params: InitiateChatToCallParams;
  phoneToCall: string;
  context: ChatToCallContext;
  conversationId: string;
}) {
  const { targetLeadId, chatLogId, params, phoneToCall, context, conversationId } = opts;
  const callLog = await CallLogModel.create({
    leadId: targetLeadId,
    sessionId: params.sessionId,
    ip: params.clientIp,
    callStatus: 'initiated',
    elevenlabsConversationId: conversationId,
    confirmedPhone: phoneToCall,
    confirmedEmail: context.author_email !== 'Not provided' ? context.author_email : undefined,
    bookTopic: context.book_topic,
    writingStage: context.writing_stage,
    servicesDiscussed: context.recommended_package,
    callSummary: `Live outbound call initiated from Chat. ${context.chat_summary}`,
    rawWebhookPayload: { sessionId: params.sessionId, chatLogId, channel: params.channel },
  });

  await Promise.allSettled([
    import('@/lib/notifications').then(({ createSystemNotification }) =>
      createSystemNotification({
        type: 'call_started',
        severity: 'info',
        title: `Live Chat Call Initiated — ${context.author_name || 'Author'}`,
        message: `Automated voice call dialing ${phoneToCall} directly from live chat.`,
        leadId: targetLeadId.toString(),
        callLogId: callLog._id.toString(),
        chatId: chatLogId ? chatLogId.toString() : undefined,
        linkUrl: `/leads/${targetLeadId}`,
        metadata: { phoneNumber: phoneToCall, conversationId },
        dedupeKey: `call_start_${callLog._id}`,
      })
    ),
    chatLogId
      ? ChatLogModel.findByIdAndUpdate(chatLogId, {
          $set: { chatOutcome: 'Call Triggered', lastCallTriggeredAt: new Date(), leadId: targetLeadId },
          $push: {
            messages: {
              role: 'system',
              content: `📞 Automated Outbound Call Dispatched to ${phoneToCall} via ElevenLabs (${context.advisor_name || 'Advisor'})`,
              timestamp: new Date(),
            },
          },
        })
      : Promise.resolve(),
  ]);

  try {
    const updatedChat = chatLogId ? await ChatLogModel.findById(chatLogId).lean() : null;
    visitorRealtimeBus.publish({
      type: 'CALL_TRIGGERED',
      sessionId: params.sessionId || '',
      timestamp: new Date().toISOString(),
      chatId: chatLogId ? chatLogId.toString() : undefined,
      chat: updatedChat,
      callDetails: {
        leadName: context.author_name || 'Author',
        phoneNumber: phoneToCall,
        conversationId,
        status: 'initiated',
        outcome: 'call_triggered',
        advisorName: context.advisor_name || 'Advisor',
        bookTopic: context.book_topic || '',
      },
    });
  } catch {}

  return callLog._id.toString();
}

/**
 * Initiates an outbound ElevenLabs phone call and links Lead, CallLog, ChatLog, and SSE bus records.
 */
export async function initiateChatToCall(params: InitiateChatToCallParams) {
  try {
    await connectDB();

    const aggregated = await aggregateChatContext(params.sessionId, {
      leadId: params.leadId,
      channel: params.channel,
      author_name: params.fullName,
      author_phone: params.phoneNumber,
      author_email: params.email,
      book_topic: params.bookTopic,
      writing_stage: params.writingStage,
      advisorName: params.advisorName,
      advisorPersona: params.advisorPersona,
    });

    if (!aggregated.success || !aggregated.context) {
      return { success: false, error: aggregated.error || 'Failed to aggregate context' };
    }

    const brandBlock = await brandCallBlockReason(params.sessionId, aggregated.leadId || params.leadId);
    if (brandBlock) return { success: false, error: brandBlock };

    const { context } = aggregated;
    const phoneToCall = context.author_phone;
    const cooldownError = await checkDuplicateDialCooldown(phoneToCall, params);
    if (cooldownError) return { success: false, error: cooldownError };

    const isLive =
      params.channel === 'live' || Boolean(params.triggerSource?.includes('live')) || Boolean(aggregated.isLiveChannel);
    const activeAdvisor = params.advisorName || context.advisor_name || 'Advisor';

    const ctxState = await buildUnifiedCallContext({ aggregated, params, context, activeAdvisor, isLive });
    const targetLeadId = await upsertLeadForOutboundCall({
      existingLeadId: aggregated.leadId || params.leadId,
      phoneToCall,
      context,
      fullConversationContext: ctxState.fullConversationContext,
      isLive,
    });

    const dynamicVariables = buildOutboundDynamicVariables({
      params,
      aggregated,
      context,
      activeAdvisor,
      isLive,
      ...ctxState,
    });

    const { targetAgentId, targetPhoneNumberId } = await resolveAgentCredentials(params, isLive);
    const callResult = await triggerOutboundCall(
      phoneToCall,
      dynamicVariables,
      targetAgentId,
      targetPhoneNumberId,
      dynamicVariables.opening_greeting ? { agent: { first_message: dynamicVariables.opening_greeting } } : undefined
    );

    if (!callResult.success) {
      await handleFailedDial({
        targetLeadId,
        chatLogId: aggregated.chatLogId,
        sessionId: params.sessionId,
        clientIp: params.clientIp,
        phoneToCall,
        isLive,
        context,
        callResult,
      });
      return { success: false, error: callResult.error || 'Failed to place call via ElevenLabs gateway' };
    }

    const conversationId = callResult.conversation_id || `conv_${Date.now()}`;
    const callLogId = await recordSuccessfulDial({
      targetLeadId,
      chatLogId: aggregated.chatLogId,
      params,
      phoneToCall,
      context,
      conversationId,
    });

    return {
      success: true,
      conversationId,
      callLogId,
      leadId: targetLeadId,
      dialedPhone: phoneToCall,
      dynamicVariables,
      message: `Call dialed successfully to ${phoneToCall}`,
    };
  } catch (error: any) {
    console.error('❌ [Chat-to-Call] Unexpected error:', error);
    return { success: false, error: error.message || 'Internal error initiating call' };
  }
}
