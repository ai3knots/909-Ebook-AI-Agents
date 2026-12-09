import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead'; // Registers Lead schema for .populate('leadId')
import { isEmmaChannelEnabled } from '@/lib/emmaSettings';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { verifyLiveChatRequestAuth } from './auth';
import { buildDelayConfig, jsonError, jsonSuccess, resolveAdvisorIdentity } from './http';
import {
  isInternalCrmPageUrl,
  resolveRequestGeoPayload,
  sanitizeVisitorPageUrl,
  syncVisitorAndMetadata,
} from './visitorMetadata';
import { resolveRequestBrand } from '@/services/brand/resolveRequestBrand';

/**
 * Handles GET /api/new-live-chat: retrieves chat history, stage, and runtime config for a session.
 */
export async function handleGetChatHistory(request: Request) {
  try {
    const authCheck = verifyLiveChatRequestAuth(request);
    if (!authCheck.authorized) {
      return jsonError(authCheck.error || 'Unauthorized', 401);
    }

    const { searchParams } = new URL(request.url);
    const sessionId =
      searchParams.get('sessionId') ||
      searchParams.get('visitorId') ||
      searchParams.get('userId') ||
      request.headers.get('x-session-id') ||
      request.headers.get('x-visitor-id');

    if (!sessionId) {
      return jsonError('sessionId is required', 400);
    }

    await connectDB();
    void LeadModel;
    const [candidates, globalEmma, runtimeConfig] = await Promise.all([
      ChatLogModel.find({ senderPsid: sessionId })
        .populate('leadId')
        .select(
          'messages agentEnabled chatStatus chatType platform conversationStage rawWebhookPayload updatedAt createdAt leadId chatSummary chatOutcome ip country countryCode city region regionCode postalCode fullAddress pageUrl pageTitle referrer visitCount stayDurationSeconds lastSeenAt visitorLastSeenAt'
        )
        .sort({ updatedAt: -1 })
        .lean(),
      isEmmaChannelEnabled('web'),
      getNewLiveChatRuntimeConfig(),
    ]);

    let chat: any =
      candidates.find((c: any) => Array.isArray(c.messages) && c.messages.length > 0) ||
      candidates[0] ||
      null;

    const delayConfig = buildDelayConfig(runtimeConfig);

    // Failsafe visitor registration on initial embed mount if widget.js POST beacon was blocked
    const trackVisitorParam = searchParams.get('trackVisitor') === '1';
    const pageUrlParam = sanitizeVisitorPageUrl(searchParams.get('pageUrl') || '');

    if (!chat && (trackVisitorParam || (pageUrlParam && !isInternalCrmPageUrl(pageUrlParam)))) {
      try {
        const tzHint = searchParams.get('tz') || undefined;
        const { geoPayload } = await resolveRequestGeoPayload({
          request,
          pageUrl: pageUrlParam,
          pageTitle: searchParams.get('pageTitle') || '',
          referrer: sanitizeVisitorPageUrl(searchParams.get('ref') || request.headers.get('referer') || ''),
          timeZoneHint: tzHint,
        });
        const mountBrand = resolveRequestBrand({
          request,
          pageUrl: pageUrlParam,
          hint: searchParams.get('brand'),
        });
        const { advisorName, advisorPersona } = resolveAdvisorIdentity(runtimeConfig, undefined, undefined, mountBrand);

        const createdDoc = await syncVisitorAndMetadata(
          sessionId,
          { timeZone: tzHint },
          {},
          geoPayload,
          {
            isVisitorPingOnly: true,
            event: 'embed_mount',
            userAgent: request.headers.get('user-agent') || '',
            advisorName,
            advisorPersona,
            brand: mountBrand,
          }
        );
        if (createdDoc) {
          chat = createdDoc.toObject ? createdDoc.toObject() : (createdDoc as any);
        }
      } catch (trackErr) {
        console.warn('[NewLiveChat GET] Non-fatal visitor sync warning:', trackErr);
      }
    }

    if (!chat) {
      return jsonSuccess({
        success: true,
        exists: false,
        sessionId,
        serverNowMs: Date.now(),
        agentEnabled: true,
        globalEmmaEnabled: globalEmma,
        humanTakeover: !globalEmma,
        activeModel: runtimeConfig.model,
        advisorPersona: LIVE_CHAT_ADVISOR.persona,
        advisorName: resolveAdvisorIdentity(
          runtimeConfig,
          undefined,
          undefined,
          resolveRequestBrand({ request, pageUrl: pageUrlParam, hint: searchParams.get('brand') })
        ).advisorName,
        delayConfig,
        messages: [],
        conversationStage: 'DISCOVERY_PACING',
      });
    }

    const chatAgentEnabled = chat.agentEnabled !== false;
    const filteredRawMessages = (chat.messages || []).filter(
      (m: any) =>
        m.role !== 'system' &&
        !String(m.content || m.text || '').startsWith('📞 Automated Outbound Call') &&
        !String(m.content || m.text || '').startsWith('[SYSTEM_EVENT')
    );

    const formattedMessages = filteredRawMessages.map((m: any, idx: number) => ({
      id: m.mid || `msg_${m.timestamp ? new Date(m.timestamp).getTime() : Date.now()}_${idx}`,
      role: m.role,
      text: m.content || m.text || '',
      options: m.options,
      seen: m.seen,
      seenAt: m.seenAt,
      deliverAt: m.deliverAt ? new Date(m.deliverAt).toISOString() : undefined,
      timestamp: m.timestamp
        ? `${new Date(m.timestamp).toLocaleTimeString('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          })} EST`
        : '',
      attachments: m.attachments,
    }));

    const rawMessages = filteredRawMessages.map((m: any, idx: number) => ({
      mid: m.mid || `msg_${m.timestamp ? new Date(m.timestamp).getTime() : Date.now()}_${idx}`,
      role: m.role,
      content: m.content || m.text || '',
      options: m.options,
      seen: m.seen,
      seenAt: m.seenAt ? new Date(m.seenAt).toISOString() : undefined,
      deliverAt: m.deliverAt ? new Date(m.deliverAt).toISOString() : undefined,
      reactions: m.reactions,
      timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : undefined,
      attachments: m.attachments,
    }));

    const { advisorName: sessionAdvisorName, advisorPersona: sessionAdvisorPersona } =
      resolveAdvisorIdentity(
        runtimeConfig,
        chat.rawWebhookPayload?.metadata?.advisorName,
        chat.rawWebhookPayload?.metadata?.advisorPersona,
        chat.brand
      );

    return jsonSuccess({
      success: true,
      exists: true,
      sessionId,
      serverNowMs: Date.now(),
      chatId: chat._id.toString(),
      agentEnabled: chatAgentEnabled,
      globalEmmaEnabled: globalEmma,
      humanTakeover: !globalEmma || !chatAgentEnabled,
      leadCaptured: Boolean(chat.leadId),
      callTriggered: chat.chatOutcome === 'Call Triggered',
      activeModel: runtimeConfig.model,
      advisorPersona: sessionAdvisorPersona,
      advisorName: sessionAdvisorName,
      delayConfig,
      visitor: chat.rawWebhookPayload?.visitor || null,
      remoteOpenCommandId: chat.rawWebhookPayload?.visitor?.remoteOpenCommandId || null,
      remoteOpenRequestedAt: chat.rawWebhookPayload?.visitor?.remoteOpenRequestedAt || null,
      conversationStage: chat.conversationStage || 'DISCOVERY_PACING',
      chatOutcome: chat.chatOutcome || null,
      visitorLastSeenAt: chat.visitorLastSeenAt ? new Date(chat.visitorLastSeenAt).toISOString() : null,
      messages: formattedMessages,
      rawMessages,
    });
  } catch (error: any) {
    console.error('Error fetching new live chat history:', error);
    return jsonError(error.message || 'Failed to fetch messages', 500);
  }
}

/**
 * Handles DELETE /api/new-live-chat: clears testing-mode chat history for a session.
 */
export async function handleDeleteChatHistory(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let sessionId =
      searchParams.get('sessionId') ||
      searchParams.get('visitorId') ||
      request.headers.get('x-session-id') ||
      request.headers.get('x-visitor-id');

    if (!sessionId) {
      try {
        const body = await request.json();
        sessionId = body?.sessionId || body?.visitorId;
      } catch {}
    }

    if (!sessionId) {
      return jsonError('sessionId is required to clear chat history', 400);
    }

    await connectDB();
    const result = await ChatLogModel.deleteMany({ senderPsid: sessionId });
    console.log(`🧹 [Testing Mode] Cleared ChatLog for session "${sessionId}". Deleted count: ${result.deletedCount}`);

    return jsonSuccess({
      success: true,
      message: 'Chat history deleted from database successfully.',
      sessionId,
      deletedCount: result.deletedCount,
    });
  } catch (error: any) {
    console.error('Error clearing chat history:', error);
    return jsonError(error.message || 'Failed to clear chat history', 500);
  }
}

