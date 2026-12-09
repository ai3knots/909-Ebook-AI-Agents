import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { validatePhone } from '@/lib/leadValidator';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import {
  deriveAdvisorNameFromAgentName,
  formatChatMessagesTranscript,
  parseExistingLeadContext,
  unifyTranscriptAdvisorName,
} from '@/lib/leadContextBuilder';
import { LIVE_CHAT_ADVISOR, resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';
import { findLatestChatLogForLead } from '@/lib/leadChatLookup';
import {
  buildScenarioCallCopy,
  detectCallScenario,
  hasRealChatMessages,
  isWebsiteLiveLead,
} from '@/lib/callGreetingBuilder';
import { analyzeChatPricingContinuity } from './pricingContinuity';
import { AggregateContextOverrides, ChatToCallContext } from './types';

async function resolveCallerAdvisorName(
  isLiveChannel: boolean,
  explicitName: string
): Promise<string> {
  if (isLiveChannel) {
    const normalized = explicitName ? resolveLiveChatAdvisorName(explicitName) : '';
    if (normalized) return normalized;
    try {
      const { getNewLiveChatRuntimeConfig } = await import('@/actions/newLiveChatHub.actions');
      const runtimeConfig = await getNewLiveChatRuntimeConfig();
      return resolveLiveChatAdvisorName(
        runtimeConfig?.advisorName || deriveAdvisorNameFromAgentName(runtimeConfig?.voiceAgentName)
      );
    } catch {
      return LIVE_CHAT_ADVISOR.name;
    }
  }

  if (explicitName) return explicitName;
  try {
    const smmCreds = await getActiveChatToCallCredentials('smm').catch(() => null);
    return deriveAdvisorNameFromAgentName(smmCreds?.agentName) || 'Emma';
  } catch {
    return 'Emma';
  }
}

/**
 * Aggregates conversation history, lead info, pricing continuity, and scenario-aware
 * opening greeting into structured dynamic variables for ElevenLabs.
 */
export async function aggregateChatContext(
  sessionId?: string,
  overrides: AggregateContextOverrides = {}
): Promise<{
  success: boolean;
  context?: ChatToCallContext;
  leadId?: string;
  lead?: any;
  isLiveChannel?: boolean;
  chatLogId?: string;
  chatLog?: any;
  error?: string;
}> {
  await connectDB();

  let chatLog: any = null;
  if (sessionId) {
    chatLog = await ChatLogModel.findOne({ senderPsid: sessionId }).populate('leadId').lean();
  }
  if (!chatLog && overrides.leadId) {
    chatLog = await ChatLogModel.findOne({ leadId: overrides.leadId })
      .sort({ updatedAt: -1 })
      .populate('leadId')
      .lean();
  }

  const directLead = overrides.leadId ? await LeadModel.findById(overrides.leadId).lean() : null;

  if (!chatLog) {
    chatLog = await findLatestChatLogForLead({
      phoneNumber: overrides.author_phone || directLead?.phoneNumber,
      email: overrides.author_email || directLead?.email,
      populateLead: true,
    });
  }

  const lead = (chatLog?.leadId as any) || directLead || null;
  const rawPayload = chatLog?.rawWebhookPayload || {};
  const visitor = rawPayload.visitor || {};
  const metadata = rawPayload.metadata || {};

  const isLiveChannel = isWebsiteLiveLead({ lead, chatLog, channel: overrides.channel });

  const resolvedName = (
    overrides.author_name ||
    (lead ? `${lead.firstName || ''} ${lead.lastName || ''}`.trim() : '') ||
    visitor.name ||
    'Author'
  ).trim();

  const rawPhone = (overrides.author_phone || visitor.phone || lead?.phoneNumber || '').trim();
  const phoneCheck = validatePhone(rawPhone);
  if (!phoneCheck.isValid || !phoneCheck.cleanPhone) {
    return {
      success: false,
      error: phoneCheck.error || 'A valid US phone number is required to place the call.',
    };
  }

  const resolvedEmail = (overrides.author_email || visitor.email || lead?.email || 'Not provided').trim();
  const resolvedTopic = (overrides.book_topic || visitor.bookTopic || lead?.bookTopic || 'Book project').trim();
  const resolvedStage = (overrides.writing_stage || visitor.writingStage || lead?.writingStage || 'In progress').trim();

  const callerAdvisorName = await resolveCallerAdvisorName(
    isLiveChannel,
    (metadata?.advisorName || overrides.advisorName || '').trim()
  );

  const messages = chatLog?.messages || [];
  const hasRealChat = hasRealChatMessages(chatLog);
  const scenario = detectCallScenario({ lead, chatLog, isLiveChannel });
  const scenarioCopy = buildScenarioCallCopy({
    scenario,
    lead,
    firstName: lead?.firstName || resolvedName,
    advisorName: callerAdvisorName,
    bookTopic: resolvedTopic,
    writingStage: resolvedStage,
    hasPriorChat: hasRealChat,
  });

  const userMessages = messages.filter((m: any) => m.role === 'user');
  const lastUserMsg = (
    overrides.last_user_message ||
    userMessages[userMessages.length - 1]?.content ||
    scenarioCopy.signupFormMessage ||
    ''
  ).trim();

  const { existingTranscript } = parseExistingLeadContext(lead?.context);
  const fullTranscript = hasRealChat
    ? formatChatMessagesTranscript(messages, resolvedName, callerAdvisorName)
    : existingTranscript
      ? unifyTranscriptAdvisorName(existingTranscript, callerAdvisorName)
      : scenarioCopy.noChatTranscriptPlaceholder;

  let summary = unifyTranscriptAdvisorName(chatLog?.chatSummary || '', callerAdvisorName);
  if (!summary || summary.startsWith('Initial author inquiry') || summary.startsWith('Author exploring')) {
    if (hasRealChat) {
      const keyTurns = messages
        .slice(-8)
        .map((m: any) => `${m.role === 'user' ? 'Author' : callerAdvisorName}: "${m.content}"`)
        .join(' | ');
      summary = keyTurns
        ? `Author chatted with ${callerAdvisorName} online about ${resolvedTopic} (${resolvedStage}). Key dialogue: ${keyTurns.slice(0, 500)}`
        : scenarioCopy.chatSummaryFallback;
    } else {
      summary = scenarioCopy.chatSummaryFallback;
    }
  }

  const pricing = analyzeChatPricingContinuity(
    `${fullTranscript} ${chatLog?.chatSummary || ''} ${resolvedStage}`,
    isLiveChannel,
    overrides.recommended_package
  );

  const context: ChatToCallContext = {
    advisor_name: callerAdvisorName,
    author_name: resolvedName,
    author_phone: phoneCheck.cleanPhone,
    author_email: resolvedEmail,
    book_topic: resolvedTopic,
    writing_stage: resolvedStage,
    service_track: overrides.service_track || pricing.serviceTrack || 'publishing',
    chat_summary: summary,
    recommended_package: pricing.resolvedPackage,
    lead_source:
      lead?.source ||
      metadata.appId ||
      chatLog?.platform ||
      (isLiveChannel ? 'Website Live Chat' : 'Social Media Messenger'),
    last_user_message: lastUserMsg,
    full_chat_transcript: fullTranscript,
    chat_history: fullTranscript,
    opening_greeting: overrides.opening_greeting || scenarioCopy.openingGreeting,
    chat_pricing_continuity_note: pricing.chatPricingContinuityNote,
    discount_given_in_chat: pricing.discountGivenInChat ? 'true' : 'false',
    quoted_plan_price: pricing.quotedPlanPrice,
    quoted_plan_name: pricing.quotedPlanName,
    call_scenario: scenarioCopy.scenario,
    lead_origin_type: scenarioCopy.leadOriginType,
    has_prior_chat: scenarioCopy.hasPriorChat,
    signup_form_message: scenarioCopy.signupFormMessage,
    signup_form_name: scenarioCopy.signupFormName,
    last_completed_stage: scenarioCopy.lastCompletedStage,
    recent_calls_context: scenarioCopy.recentCallsContext,
    objective_note: scenarioCopy.objectiveNote,
  };

  return {
    success: true,
    context,
    leadId: lead?._id ? lead._id.toString() : overrides.leadId || undefined,
    lead,
    isLiveChannel,
    chatLogId: chatLog?._id ? chatLog._id.toString() : undefined,
    chatLog: chatLog
      ? {
          _id: chatLog._id.toString(),
          platform: chatLog.platform || 'web',
          chatType: chatLog.chatType,
          conversationStage: chatLog.conversationStage,
          chatSummary: summary,
          messages: chatLog.messages || [],
        }
      : null,
  };
}
