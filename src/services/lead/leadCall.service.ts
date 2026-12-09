import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { aggregateChatContext, initiateChatToCall } from '@/lib/chatToCall';
import {
  buildLeadConversationContext,
  deriveAdvisorNameFromAgentName,
  formatAgentNotesBlock,
} from '@/lib/leadContextBuilder';
import {
  getCurrentAgentId,
  getSelectedPhoneNumber,
  fetchAllAgents,
  fetchPhoneNumbers,
} from '@/actions/agent.actions';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { completePendingFollowUpOnManualCall } from '@/lib/followUpHistory';
import { fail, getAuthorName, ok } from '@/lib/shared';
import { findLatestChatLogForLead } from '@/lib/leadChatLookup';
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName, resolveLiveChatVoiceAgentName } from '@/lib/liveChatAdvisorConfig';
import {
  buildAvailableLeadContextBlock,
  buildScenarioCallCopy,
  detectCallScenario,
  hasRealChatMessages,
  isWebsiteLiveLead,
} from '@/lib/callGreetingBuilder';

const ACTIVE_CALL_STATUSES = ['initiating', 'in_progress', 'ringing'];
const PLACEHOLDER_FIRST_NAMES = new Set([
  'author',
  'inbound caller',
  'unknown',
  'visitor',
  'there',
]);

export interface ManualCallPayload {
  leadId: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  dynamicVariablesOverrides?: Record<string, string>;
}

/**
 * Loads lead profile, latest linked chat context, active voice credentials, and ElevenLabs
 * agents/phone numbers in parallel for the Call Review modal.
 */
export async function buildLeadCallPreview(leadId: string) {
  try {
    await connectDB();

    // Start ElevenLabs metadata fetches immediately in parallel with MongoDB lead + chat lookup
    const agentsPromise = fetchAllAgents().catch(() => null);
    const phonesPromise = fetchPhoneNumbers().catch(() => null);

    const lead = await Lead.findById(leadId).lean();
    if (!lead) {
      return fail('Lead not found');
    }

    const chatLog = await findLatestChatLogForLead({
      leadId: lead._id,
      phoneNumber: lead.phoneNumber,
      email: lead.email,
    });

    const authorFullName = getAuthorName(lead, '');
    const isLive = isWebsiteLiveLead({ lead, chatLog });

    const aggregated = await aggregateChatContext(chatLog?.senderPsid, {
      leadId: lead._id.toString(),
      channel: isLive ? 'live' : 'smm',
      author_name: authorFullName,
      author_phone: lead.phoneNumber,
      author_email: lead.email,
      book_topic: lead.bookTopic,
      writing_stage: lead.writingStage,
      advisorName: isLive ? LIVE_CHAT_ADVISOR.name : undefined,
    });

    const ctx = aggregated.context;

    const [activeCreds, allAgentsRaw, allPhoneNumbersRaw] = await Promise.all([
      getActiveChatToCallCredentials(isLive ? 'live' : 'smm'),
      agentsPromise,
      phonesPromise,
    ]);

    const resolvedAdvisor = isLive
      ? resolveLiveChatAdvisorName(deriveAdvisorNameFromAgentName(activeCreds.agentName))
      : deriveAdvisorNameFromAgentName(activeCreds.agentName) || 'Emma';

    const hasPriorChat = hasRealChatMessages(chatLog);
    const callScenario =
      ctx?.call_scenario || detectCallScenario({ lead, chatLog, isLiveChannel: isLive });
    const scenarioCopy = buildScenarioCallCopy({
      scenario: callScenario,
      lead,
      firstName: lead.firstName || authorFullName,
      advisorName: resolvedAdvisor,
      bookTopic: lead.bookTopic || ctx?.book_topic,
      writingStage: lead.writingStage || ctx?.writing_stage,
      hasPriorChat,
    });

    const humanAgentNotesBlock = formatAgentNotesBlock((lead as any).agentNotes);
    const availableLeadBlock = buildAvailableLeadContextBlock(lead);
    const fullPreviewContext = buildLeadConversationContext({
      messages: chatLog?.messages || [],
      authorName: ctx?.author_name || authorFullName || 'Author',
      advisorName: resolvedAdvisor,
      objectiveNote:
        scenarioCopy.objectiveNote ||
        availableLeadBlock ||
        `Author follow-up regarding: ${lead.bookTopic || 'book publishing'}`,
      existingContext: lead.context,
      fallbackTranscript: hasPriorChat ? ctx?.full_chat_transcript : undefined,
      agentNotes: (lead as any).agentNotes,
    });

    const defaultAgentId = activeCreds.agentId;
    const defaultPhoneId = activeCreds.agentPhoneNumberId;

    const availableAgents = (allAgentsRaw?.agents || []).map((a: any) => ({
      id: a.agent_id || a.id,
      name: a.name || a.agent_id || a.id,
    }));

    if (defaultAgentId && !availableAgents.some((a: any) => a.id === defaultAgentId)) {
      availableAgents.unshift({
        id: defaultAgentId,
        name: isLive
          ? resolveLiveChatVoiceAgentName(activeCreds.agentName)
          : activeCreds.agentName || 'Emma - Chat to Call Voice Agent',
      });
    }

    const availablePhoneNumbers = (allPhoneNumbersRaw || []).map((p: any) => ({
      id: p.phone_number_id || p.id,
      phoneNumber: p.phone_number,
      label: p.label || p.phone_number,
    }));

    return ok({
      availableAgents,
      availablePhoneNumbers,
      callScenario,
      leadOriginType: scenarioCopy.leadOriginType,
      hasPriorChat,
      lead: {
        _id: lead._id.toString(),
        firstName: lead.firstName,
        lastName: lead.lastName,
        phoneNumber: lead.phoneNumber,
        email: lead.email || '',
        company: lead.company || '',
        bookTopic: lead.bookTopic || '',
        writingStage: lead.writingStage || '',
        source: lead.source || '',
        leadSource: lead.leadSource || '',
        context: fullPreviewContext,
        callStatus: lead.callStatus,
      },
      agent: {
        id: defaultAgentId,
        name: isLive
          ? resolveLiveChatVoiceAgentName(activeCreds.agentName)
          : activeCreds.agentName || 'Emma - Chat to Call Voice Agent',
        phoneNumberId: defaultPhoneId,
        phoneNumber:
          activeCreds.phoneNumber ||
          (isLive ? LIVE_CHAT_ADVISOR.defaultOutboundPhone : '+1 (972) 961-2852'),
      },
      chatLog: chatLog
        ? {
            _id: chatLog._id.toString(),
            platform: chatLog.platform || 'web',
            conversationStage: chatLog.conversationStage || 'INITIAL_ENGAGEMENT',
            chatSummary: chatLog.chatSummary || ctx?.chat_summary || '',
            messageCount: chatLog.messages?.length || 0,
            messages: (chatLog.messages || []).map((m: any) => ({
              role: m.role,
              content: m.content,
              timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : null,
            })),
          }
        : null,
      dynamicVariables: {
        advisor_name: resolvedAdvisor,
        author_name: ctx?.author_name || lead.firstName || 'Author',
        author_phone: ctx?.author_phone || lead.phoneNumber,
        author_email: ctx?.author_email || lead.email || 'Not provided',
        book_topic: lead.bookTopic || ctx?.book_topic || '',
        writing_stage: lead.writingStage || ctx?.writing_stage || '',
        service_track: ctx?.service_track || 'publishing',
        recommended_package:
          ctx?.recommended_package ||
          (isLive ? 'Nationwide Publishing Plan ($999)' : 'Nationwide Publishing Plan ($399)'),
        chat_summary: ctx?.chat_summary || scenarioCopy.chatSummaryFallback,
        last_user_message: ctx?.last_user_message || scenarioCopy.signupFormMessage || '',
        full_chat_transcript: hasPriorChat
          ? ctx?.full_chat_transcript || scenarioCopy.noChatTranscriptPlaceholder
          : scenarioCopy.noChatTranscriptPlaceholder,
        chat_history: hasPriorChat
          ? ctx?.chat_history || ctx?.full_chat_transcript || scenarioCopy.noChatTranscriptPlaceholder
          : scenarioCopy.noChatTranscriptPlaceholder,
        opening_greeting: ctx?.opening_greeting || scenarioCopy.openingGreeting,
        lead_origin_type: scenarioCopy.leadOriginType,
        has_prior_chat: scenarioCopy.hasPriorChat,
        signup_form_message: scenarioCopy.signupFormMessage,
        signup_form_name: scenarioCopy.signupFormName,
        last_completed_stage: scenarioCopy.lastCompletedStage,
        context: fullPreviewContext,
        human_agent_notes: humanAgentNotesBlock || 'None',
        agent_instructions: humanAgentNotesBlock || 'None',
        recent_calls_context: scenarioCopy.recentCallsContext,
        lead_source: lead.source || ctx?.lead_source || 'CRM Lead Center',
        company: LIVE_CHAT_ADVISOR.companyName,
        call_direction: 'outbound',
        found: 'true',
      },
    });
  } catch (error: unknown) {
    console.error('Error fetching lead call preview:', error);
    return fail(error, 'Failed to fetch lead call preview.');
  }
}

/**
 * Initiates an immediate outbound ElevenLabs voice call for a lead with optional variable overrides,
 * resolving channel-appropriate agent credentials and fulfilling any pending scheduled follow-up.
 */
export async function dispatchManualCallWithVariables(payload: ManualCallPayload) {
  try {
    await connectDB();
    const lead = await Lead.findById(payload.leadId);
    if (!lead) {
      return fail('Lead not found');
    }

    if (ACTIVE_CALL_STATUSES.includes(lead.callStatus)) {
      return fail('Call is already active for this lead.');
    }

    const linkedChat = await findLatestChatLogForLead({
      leadId: lead._id,
      phoneNumber: lead.phoneNumber,
      email: lead.email,
      select: 'senderPsid chatType platform messages rawWebhookPayload.metadata',
    });

    const isLive = isWebsiteLiveLead({ lead, chatLog: linkedChat });

    // Fetch active credentials (and fallback global agent/phone for non-live channels) in parallel
    const [activeCreds, fallbackAgentId, fallbackPhoneId] = await Promise.all([
      getActiveChatToCallCredentials(isLive ? 'live' : 'smm'),
      isLive || payload.agentId ? Promise.resolve(null) : getCurrentAgentId(),
      isLive || payload.agentPhoneNumberId ? Promise.resolve(null) : getSelectedPhoneNumber(),
    ]);

    const sessionMeta = linkedChat?.rawWebhookPayload?.metadata || {};
    const targetAgentId =
      payload.agentId ||
      sessionMeta.voiceAgentId ||
      (isLive ? activeCreds.agentId : fallbackAgentId || activeCreds.agentId);
    const targetPhoneId =
      payload.agentPhoneNumberId ||
      sessionMeta.outboundPhoneNumberId ||
      (isLive ? activeCreds.agentPhoneNumberId : fallbackPhoneId || activeCreds.agentPhoneNumberId);

    const advisorLabel = isLive
      ? resolveLiveChatAdvisorName(
          sessionMeta.advisorName || deriveAdvisorNameFromAgentName(activeCreds.agentName)
        )
      : sessionMeta.advisorName || deriveAdvisorNameFromAgentName(activeCreds.agentName) || 'Emma';

    const scenario = detectCallScenario({ lead, chatLog: linkedChat, isLiveChannel: isLive });
    const scenarioCopy = buildScenarioCallCopy({
      scenario,
      lead,
      firstName: lead.firstName,
      advisorName: advisorLabel,
      bookTopic: payload.dynamicVariablesOverrides?.book_topic || lead.bookTopic,
      writingStage: payload.dynamicVariablesOverrides?.writing_stage || lead.writingStage,
      hasPriorChat: hasRealChatMessages(linkedChat),
    });

    const humanNotesBlock = formatAgentNotesBlock((lead as any).agentNotes);
    const mergedCustomVars: Record<string, string> = {
      ...(humanNotesBlock
        ? { human_agent_notes: humanNotesBlock, agent_instructions: humanNotesBlock }
        : {}),
      lead_origin_type: scenarioCopy.leadOriginType,
      has_prior_chat: scenarioCopy.hasPriorChat,
      signup_form_message: scenarioCopy.signupFormMessage,
      signup_form_name: scenarioCopy.signupFormName,
      opening_greeting: scenarioCopy.openingGreeting,
      ...(payload.dynamicVariablesOverrides || {}),
    };

    if (payload.dynamicVariablesOverrides?.context) {
      lead.context = buildLeadConversationContext({
        existingContext: payload.dynamicVariablesOverrides.context,
        agentNotes: (lead as any).agentNotes,
      });
      await lead.save();
    }

    const result = await initiateChatToCall({
      leadId: lead._id.toString(),
      phoneNumber: payload.dynamicVariablesOverrides?.author_phone || lead.phoneNumber,
      fullName: payload.dynamicVariablesOverrides?.author_name || getAuthorName(lead, ''),
      email: payload.dynamicVariablesOverrides?.author_email || lead.email,
      bookTopic: payload.dynamicVariablesOverrides?.book_topic || lead.bookTopic,
      writingStage: payload.dynamicVariablesOverrides?.writing_stage || lead.writingStage,
      callReason: payload.dynamicVariablesOverrides?.context || lead.context,
      agentId: targetAgentId,
      agentPhoneNumberId: targetPhoneId,
      channel: isLive ? 'live' : undefined,
      advisorName: advisorLabel,
      advisorPersona: advisorLabel === 'Alex' ? 'alex' : 'emma',
      triggerSource: 'crm_manual_dial_modal_direct',
      customDynamicVariables: mergedCustomVars,
    });

    if (!result.success) {
      return fail(result.error || 'Failed to initiate call via ElevenLabs');
    }

    await completePendingFollowUpOnManualCall({
      leadId: lead._id.toString(),
      conversationId: result.conversationId,
      triggerSource: 'crm_manual_lead_call',
      summary: `Manually dialed from CRM Leads page (Conversation ${result.conversationId || 'initiated'}) — scheduled follow-up marked completed.`,
    }).catch((err) => console.warn('Non-fatal follow-up completion warning:', err));

    return ok({
      conversationId: result.conversationId,
      dialedPhone: result.dialedPhone,
      message: `Call dialed successfully to ${result.dialedPhone} via ${advisorLabel}!`,
    });
  } catch (error: unknown) {
    console.error('Error in dispatchManualCallWithVariables:', error);
    return fail(error, 'Failed to trigger call');
  }
}
