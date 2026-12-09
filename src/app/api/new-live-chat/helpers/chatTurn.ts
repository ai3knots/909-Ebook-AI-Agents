import connectDB from '@/lib/mongodb';
import type { BrandKey } from '@/lib/brands';
import ChatLogModel from '@/models/ChatLog';
import { executeNewLiveChatAgent } from '@/chat_to_call/new_livechat';
import { appendChatMessage } from '@/lib/chatLog';
import { isEmmaChannelEnabled } from '@/lib/emmaSettings';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { extractAuthorNameFromMessages, isPlaceholderName } from '@/lib/authorName';
import { enqueueStayTimeUpdate } from '@/lib/stayTimeBuffer';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { buildDelayConfig, jsonError, jsonSuccess, resolveAdvisorIdentity } from './http';
import {
  parseCampaignAndDeviceFromUrl,
  publishUserMessageSse,
  sanitizeVisitorPageUrl,
  syncVisitorAndMetadata,
  syncVisitorReplySeenAndName,
  type VisitorGeoPayload,
} from './visitorMetadata';
import { resumeAgentAfterOptOut } from '@/services/chat/optOutResume.service';

/**
 * Normalizes incoming message text and attachment descriptors from POST request payloads.
 */
export function normalizeIncomingMessagePayload(body: Record<string, any>) {
  const { message, text, userMessage, attachments = [], imageUrl } = body;
  const rawAttachments: any[] = Array.isArray(attachments) ? attachments : [];
  const normalizedAttachments = rawAttachments
    .filter((a) => a && typeof a.url === 'string' && a.url.trim().length > 0)
    .map((a) => ({
      type:
        a.type === 'image' || a.type === 'audio' || a.type === 'video' || a.type === 'file'
          ? a.type
          : (/\.(jpeg|jpg|png|gif|webp)$/i.test(a.url) ? 'image' : 'file') as
              | 'image'
              | 'audio'
              | 'video'
              | 'file',
      url: a.url.trim(),
      ...(a.name ? { name: String(a.name) } : {}),
      ...(typeof a.size === 'number' ? { size: a.size } : {}),
    }));
  if (normalizedAttachments.length === 0 && typeof imageUrl === 'string' && imageUrl.trim()) {
    normalizedAttachments.push({ type: 'image', url: imageUrl.trim(), name: 'Shared image' });
  }

  const attachmentFallbackText =
    normalizedAttachments.length > 0
      ? normalizedAttachments[0].type === 'image'
        ? '[Sent an image]'
        : `[Sent an attachment${normalizedAttachments[0].name ? `: ${normalizedAttachments[0].name}` : ''}]`
      : '';

  const incomingText = (message || text || userMessage || attachmentFallbackText).trim();

  return { normalizedAttachments, incomingText };
}

export interface HandleChatTurnParams {
  body: Record<string, any>;
  currentSessionId: string;
  incomingBurstMessages: any[];
  imageUrl?: string;
  visitor: any;
  metadata: any;
  skipServerDelay: boolean;
  resolvedPageUrl: string;
  resolvedPageTitle: string;
  resolvedReferrer: string;
  requestUserAgent: string;
  clientIp: string;
  geo: any;
  geoPayload: VisitorGeoPayload;
  authMode?: 'api_key' | 'same_origin' | 'open';
  turnStartedAt: number;
  /** Brand resolved for this request; the ChatLog's stored brand wins once it exists. */
  brand: BrandKey;
}

/**
 * Processes an incoming user turn: persists message(s), stamps metadata/visitor identity,
 * streams updates via SSE, executes the LangGraph agent (unless human takeover is active), and returns the reply.
 */
export async function handleChatTurn(params: HandleChatTurnParams) {
  const {
    body,
    currentSessionId,
    incomingBurstMessages,
    imageUrl,
    visitor,
    metadata,
    skipServerDelay,
    resolvedPageUrl,
    resolvedPageTitle,
    resolvedReferrer,
    requestUserAgent,
    clientIp,
    geo,
    geoPayload,
    authMode,
    turnStartedAt,
    brand,
  } = params;

  const { normalizedAttachments, incomingText } = normalizeIncomingMessagePayload(body);

  if (!incomingText && normalizedAttachments.length === 0) {
    return jsonError('Message text or attachment is required', 400);
  }

  await connectDB();
  const runtimeConfig = await getNewLiveChatRuntimeConfig();
  const delayConfig = buildDelayConfig(runtimeConfig);

  // Persist visitor geolocation, active page URL, and campaign metadata
  await syncVisitorAndMetadata(currentSessionId, visitor, metadata, geoPayload, {
    isVisitorPingOnly: false,
    event: 'user_message',
    userAgent: requestUserAgent,
    brand,
  });

  // Sync any frontend proactive agent messages to DB if session has no prior history
  const proactiveMsgs = Array.isArray(body.proactiveMessages)
    ? body.proactiveMessages
    : Array.isArray(body.initialAgentMessages)
      ? body.initialAgentMessages
      : [];

  if (proactiveMsgs.length > 0) {
    const existing = await ChatLogModel.findOne({ senderPsid: currentSessionId })
      .sort({ updatedAt: -1 })
      .select('messages')
      .lean();
    if (!existing || !existing.messages || existing.messages.length === 0) {
      for (const pMsg of proactiveMsgs) {
        const content = (pMsg.content || pMsg.text || '').trim();
        if (content) {
          await appendChatMessage({
            senderPsid: currentSessionId,
            platform: 'web',
            chatType: 'Live',
            role: 'agent',
            content,
            ...(pMsg.id || pMsg.mid ? { mid: String(pMsg.id || pMsg.mid) } : {}),
          });
        }
      }
    }
  }

  // Persist user's message(s) (splitting multi-burst client messages into individual bubbles)
  const userTurnsToSave: Array<{ mid?: string; text: string; attachments?: any[] }> =
    Array.isArray(incomingBurstMessages) && incomingBurstMessages.length > 0
      ? incomingBurstMessages.map((m: any) => ({
          mid: m.mid || m.id || undefined,
          text: (m.text || m.content || '').trim(),
          attachments: Array.isArray(m.attachments) ? m.attachments : [],
        }))
      : [
          {
            mid: body?.mid || body?.id || undefined,
            text: incomingText,
            attachments: normalizedAttachments,
          },
        ];

  let chatLog: any = null;
  for (const turn of userTurnsToSave) {
    if (!turn.text && (!turn.attachments || turn.attachments.length === 0)) continue;
    chatLog = await appendChatMessage({
      senderPsid: currentSessionId,
      platform: 'web',
      chatType: 'Live',
      role: 'user',
      content: turn.text,
      ...(turn.mid ? { mid: String(turn.mid) } : {}),
      ...(turn.attachments && turn.attachments.length > 0 ? { attachments: turn.attachments } : {}),
    });
  }

  if (!chatLog) {
    chatLog = await appendChatMessage({
      senderPsid: currentSessionId,
      platform: 'web',
      chatType: 'Live',
      role: 'user',
      content: incomingText,
      ...(body?.mid || body?.id ? { mid: String(body.mid || body.id) } : {}),
      ...(normalizedAttachments.length > 0 ? { attachments: normalizedAttachments } : {}),
    });
  }

  // Stamp top-level ip, country, pageUrl, and unified session advisor identity directly on chatLog
  const existingMeta = chatLog.rawWebhookPayload?.metadata || {};
  const existingVisitor = chatLog.rawWebhookPayload?.visitor || {};
  const cleanExistingVisitorPageUrl = sanitizeVisitorPageUrl(existingVisitor.pageUrl || chatLog.pageUrl);
  const cleanExistingVisitorReferrer = sanitizeVisitorPageUrl(existingVisitor.referrer || chatLog.referrer);
  const finalPageUrl = resolvedPageUrl || cleanExistingVisitorPageUrl || '';
  const finalReferrer = resolvedReferrer || cleanExistingVisitorReferrer || '';
  const sanitizedVisitorInput = visitor && typeof visitor === 'object' ? { ...visitor } : {};
  delete sanitizedVisitorInput.pageUrl;
  delete sanitizedVisitorInput.referrer;

  const campaignMeta = parseCampaignAndDeviceFromUrl(finalPageUrl, finalReferrer, requestUserAgent, {
    ...existingVisitor,
    ...sanitizedVisitorInput,
  });
  const { advisorName: pinnedAdvisorName, advisorPersona: pinnedAdvisorPersona } =
    resolveAdvisorIdentity(runtimeConfig, existingMeta.advisorName, existingMeta.advisorPersona, chatLog.brand ?? brand);
  const pinnedVoiceAgentId = existingMeta.voiceAgentId || runtimeConfig.voiceAgentId || '';
  const pinnedPhoneId = existingMeta.outboundPhoneNumberId || runtimeConfig.outboundPhoneNumberId || '';
  const pinnedPhone = existingMeta.outboundPhoneNumber || runtimeConfig.outboundPhoneNumber || '';

  const nextOutcome =
    !chatLog.chatOutcome || chatLog.chatOutcome === 'Visited Page'
      ? 'Discovery'
      : chatLog.chatOutcome;

  const existingTimeline = Array.isArray(existingVisitor.visitorTimeline)
    ? existingVisitor.visitorTimeline
    : [];
  const nextTimeline = !existingVisitor.chatEngaged
    ? [
        ...existingTimeline,
        {
          event: 'chat_started',
          timestamp: new Date().toISOString(),
          staySeconds: chatLog.stayDurationSeconds || 1,
          ...(finalPageUrl ? { pageUrl: finalPageUrl } : {}),
          ip: clientIp,
        },
      ].slice(-50)
    : existingTimeline;

  const detectedVisitorNameForPayload =
    (!isPlaceholderName(existingVisitor.name) && existingVisitor.name) ||
    extractAuthorNameFromMessages(chatLog.messages || []) ||
    undefined;
  const detectedVisitorParts = detectedVisitorNameForPayload
    ? detectedVisitorNameForPayload.trim().split(/\s+/)
    : [];

  await ChatLogModel.updateOne(
    { _id: chatLog._id },
    {
      $set: {
        chatStatus: 'completed',
        chatOutcome: nextOutcome,
        lastSeenAt: new Date(),
        ip: clientIp,
        country: geo.country,
        countryCode: geo.countryCode,
        city: geo.city || chatLog.city || '',
        region: geo.region || chatLog.region || '',
        regionCode: geo.regionCode || chatLog.regionCode || '',
        postalCode: geo.postalCode || chatLog.postalCode || '',
        fullAddress: geo.fullAddress || chatLog.fullAddress || '',
        ...(finalPageUrl ? { pageUrl: finalPageUrl } : {}),
        pageTitle: resolvedPageTitle || chatLog.pageTitle || '',
        ...(finalReferrer ? { referrer: finalReferrer } : {}),
        'rawWebhookPayload.visitor': {
          ...existingVisitor,
          ...sanitizedVisitorInput,
          ...campaignMeta,
          ...geoPayload,
          ...(detectedVisitorNameForPayload && !isPlaceholderName(detectedVisitorNameForPayload)
            ? {
                name: detectedVisitorNameForPayload.trim(),
                firstName: detectedVisitorParts[0] || detectedVisitorNameForPayload.trim(),
                lastName: detectedVisitorParts.slice(1).join(' '),
              }
            : {}),
          pageUrl: finalPageUrl,
          pageTitle: resolvedPageTitle || existingVisitor.pageTitle || chatLog.pageTitle || '',
          referrer: finalReferrer,
          chatEngaged: true,
          hasInteracted: true,
          engagementOutcome: 'chatted',
          visitorTimeline: nextTimeline,
          firstVisitedAt: existingVisitor.firstVisitedAt || chatLog.createdAt || new Date().toISOString(),
          lastSeenAt: new Date().toISOString(),
        },
        'rawWebhookPayload.metadata.advisorName': pinnedAdvisorName,
        'rawWebhookPayload.metadata.advisorPersona': pinnedAdvisorPersona,
        ...(pinnedVoiceAgentId ? { 'rawWebhookPayload.metadata.voiceAgentId': pinnedVoiceAgentId } : {}),
        ...(pinnedPhoneId ? { 'rawWebhookPayload.metadata.outboundPhoneNumberId': pinnedPhoneId } : {}),
        ...(pinnedPhone ? { 'rawWebhookPayload.metadata.outboundPhoneNumber': pinnedPhone } : {}),
      },
    }
  );

  await syncVisitorReplySeenAndName(chatLog, new Date());

  enqueueStayTimeUpdate({
    sessionId: currentSessionId,
    stayDurationSeconds: chatLog.stayDurationSeconds || 1,
    isOnline: true,
    hasInteracted: true,
    hasChatted: true,
    pageUrl: finalPageUrl,
  });

  await publishUserMessageSse({
    sessionId: currentSessionId,
    chatLogId: chatLog._id,
    // Previews show the newest bubble only; a burst is never shown to anyone as one joined message.
    latestMessageText: userTurnsToSave[userTurnsToSave.length - 1]?.text || incomingText,
  });

  // A visitor who said STOP and now writes again gets replies again (human takeovers stay as they are).
  await resumeAgentAfterOptOut(chatLog._id, incomingText);

  // Check if human consultant takeover is active on this session or global web channel is paused
  const globalOn = await isEmmaChannelEnabled('web');
  const latestChat = await ChatLogModel.findById(chatLog._id)
    .select('agentEnabled messages leadId conversationStage')
    .lean();
  const chatAgentEnabled = latestChat ? latestChat.agentEnabled !== false : true;

  if (!globalOn || !chatAgentEnabled) {
    console.log(
      `[New Live Chat API] Human takeover active for ${currentSessionId} (global=${globalOn}, chat=${chatAgentEnabled})`
    );
    return jsonSuccess({
      success: true,
      sessionId: currentSessionId,
      chatLogId: chatLog._id.toString(),
      conversationStage: latestChat?.conversationStage || 'DISCOVERY_PACING',
      reply: '',
      replies: [],
      agentEnabled: false,
      humanTakeover: true,
      leadCaptured: Boolean(latestChat?.leadId),
      callTriggered: false,
      activeModel: runtimeConfig.model,
      delayConfig,
      timestamp: new Date().toISOString(),
    });
  }

  // Execute new_livechat LangGraph agent
  const result = await executeNewLiveChatAgent({
    sessionId: currentSessionId,
    userMessage: incomingText,
    attachments: normalizedAttachments,
    imageUrl,
    platform: 'web',
    chatType: 'Live',
    channel: 'live',
    skipPersistUserMessage: true,
    clientIp,
    turnStartedAtMs: turnStartedAt,
    brand,
    delayConfig: skipServerDelay ? { delayEnabled: false } : delayConfig,
  });

  // Re-read fresh ChatLog + populated Lead so SSE & caller see updated reply, takeover & lead state
  const refreshedChat = await ChatLogModel.findById(result.chatLogId).populate('leadId').lean();
  const tookOverMidTurn = refreshedChat?.agentEnabled === false || (result as any).humanTakeover === true;

  if (refreshedChat) {
    visitorRealtimeBus.publish({
      type: 'CHAT_MESSAGE_ADDED',
      sessionId: currentSessionId,
      chatId: result.chatLogId,
      timestamp: new Date().toISOString(),
      isOnline: true,
      chat: JSON.parse(JSON.stringify(refreshedChat)),
      ...(refreshedChat.leadId && typeof refreshedChat.leadId === 'object'
        ? { lead: JSON.parse(JSON.stringify(refreshedChat.leadId)) }
        : {}),
    });
  }

  // Enforce natural human reply delay on server for external API consumers (when not handled on client)
  if (
    authMode === 'api_key' &&
    !skipServerDelay &&
    runtimeConfig.delayEnabled &&
    runtimeConfig.delaySeconds > 0
  ) {
    const targetTotalMs = runtimeConfig.delaySeconds * 1000;
    const elapsedMs = Date.now() - turnStartedAt;
    const remainingMs = Math.max(0, targetTotalMs - elapsedMs);
    if (remainingMs > 50) {
      await new Promise((resolve) => setTimeout(resolve, remainingMs));
    }
  }

  return jsonSuccess({
    success: true,
    sessionId: result.sessionId,
    chatLogId: result.chatLogId,
    conversationStage: result.stage,
    reply: tookOverMidTurn ? '' : result.reply,
    replies: tookOverMidTurn ? [] : result.replies,
    replyDeliverAtIso: tookOverMidTurn ? [] : result.replyDeliverAtIso || [],
    agentEnabled: !tookOverMidTurn,
    humanTakeover: tookOverMidTurn,
    leadCaptured: Boolean(refreshedChat?.leadId),
    callTriggered: result.callTriggered || false,
    activeModel: runtimeConfig.model,
    delayConfig,
    serverNowMs: Date.now(),
    timestamp: new Date().toISOString(),
  });
}

