import { NextResponse } from 'next/server';
import type { BrandKey } from '@/lib/brands';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { appendChatMessage } from '@/lib/chatLog';
import { extractClientIp } from '@/lib/geoIp';
import { enqueueStayTimeUpdate, flushVisitorExitImmediately } from '@/lib/stayTimeBuffer';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { followUpMessageId } from '@/lib/liveChatFollowUpSteps';
import { normalizeIncomingMessagePayload } from './chatTurn';
import { getFastRuntimeConfig, jsonError, jsonSuccess, resolveAdvisorIdentity } from './http';
import {
  formatEstDateKey,
  isInternalCrmPageUrl,
  publishUserMessageSse,
  sanitizeVisitorPageUrl,
  syncVisitorAndMetadata,
  syncVisitorReplySeenAndName,
  type VisitorGeoPayload,
} from './visitorMetadata';
import {
  dispatchAdminOpenWidgetCommand,
  persistInactivityCheckMessage,
  isIdleMessageBlocked,
  parseFollowUpRequest,
  resolveFollowUpGate,
  updateVisitorWidgetState,
} from './widgetState';

const PUBLIC_EVENT_TYPES = new Set([
  'visitor_ping',
  'stay_ping',
  'typing_ping',
  'widget_state',
  'record_initial_greeting',
  'persist_user_message',
  'mark_seen',
]);

/**
 * Returns true if the POST `type` is a lightweight widget/visitor beacon permitted without API-key auth.
 */
export function isPublicLiveChatEventType(type?: string): boolean {
  return Boolean(type && PUBLIC_EVENT_TYPES.has(type));
}

export interface LiveChatGeoContext {
  clientIp: string;
  geo: any;
  geoPayload: VisitorGeoPayload;
  resolvedPageTitle: string;
  resolvedReferrer: string;
  requestUserAgent: string;
}

export interface LiveChatEventDispatchContext {
  request: Request;
  body: Record<string, any>;
  currentSessionId: string;
  resolvedPageUrl: string;
  /** Brand resolved for this request (see resolveRequestBrand). */
  brand: BrandKey;
  visitor: any;
  metadata: any;
  getGeoContext: () => Promise<LiveChatGeoContext>;
}

function handleTypingPing(ctx: LiveChatEventDispatchContext) {
  const previewText = typeof ctx.body?.previewText === 'string' ? ctx.body.previewText : '';
  visitorRealtimeBus.publish({
    type: 'VISITOR_TYPING',
    sessionId: ctx.currentSessionId,
    isTyping: ctx.body?.isTyping !== false,
    previewText,
    timestamp: new Date().toISOString(),
  });
  return jsonSuccess(
    { success: true, type: 'typing_ping', sessionId: ctx.currentSessionId, previewText },
    200,
    ctx.request
  );
}

async function handleWidgetStatePing(ctx: LiveChatEventDispatchContext) {
  const isOpen = ctx.body?.widgetIsOpen === true || ctx.body?.widgetState === 'open';
  const isAutoOpen = Boolean(ctx.body?.isAutoOpen);
  const updatedChat = await updateVisitorWidgetState({
    sessionId: ctx.currentSessionId,
    isOpen,
    isAutoOpen,
    eventLabel: typeof ctx.body?.event === 'string' ? ctx.body.event : undefined,
  });
  return jsonSuccess(
    {
      success: true,
      type: 'widget_state',
      sessionId: ctx.currentSessionId,
      widgetIsOpen: isOpen,
      widgetState: isOpen ? 'open' : 'minimized',
      updated: Boolean(updatedChat),
    },
    200,
    ctx.request
  );
}

async function handleAdminOpenWidget(ctx: LiveChatEventDispatchContext) {
  const dispatched = await dispatchAdminOpenWidgetCommand(ctx.currentSessionId);
  return jsonSuccess(
    {
      success: true,
      type: 'admin_open_widget',
      sessionId: ctx.currentSessionId,
      ...(dispatched || {}),
    },
    200,
    ctx.request
  );
}

async function handleRecordInitialGreeting(ctx: LiveChatEventDispatchContext) {
  const greeting = ctx.body?.greeting;
  if (!greeting || (!greeting.content && !greeting.text)) {
    return jsonError('Missing greeting payload', 400, ctx.request);
  }

  await connectDB();
  const clientIp = extractClientIp(ctx.request);
  const greetingContent = greeting.content || greeting.text || '';
  const greetingOptions = Array.isArray(greeting.options) ? greeting.options : [];

  const initialTurn: any = {
    mid: greeting.id || `intro_${Date.now()}_1`,
    role: 'agent',
    content: greetingContent,
    options: greetingOptions,
    seen: false,
    timestamp: new Date(),
  };

  const candidates = await ChatLogModel.find({ senderPsid: ctx.currentSessionId }).sort({ updatedAt: -1 });
  let chatDoc: any =
    candidates.find((c: any) => Array.isArray(c.messages) && c.messages.length > 0) ||
    candidates[0] ||
    null;

  if (!chatDoc) {
    chatDoc = await ChatLogModel.findOneAndUpdate(
      { senderPsid: ctx.currentSessionId },
      {
        $setOnInsert: {
          senderPsid: ctx.currentSessionId,
          platform: 'web',
          chatType: 'Live',
          conversationStage: 'DISCOVERY_PACING',
          agentEnabled: true,
          brand: ctx.brand,
          messages: [initialTurn],
          ...(ctx.resolvedPageUrl ? { pageUrl: ctx.resolvedPageUrl } : {}),
          ...(clientIp ? { ip: clientIp } : {}),
        },
        $set: { chatStatus: 'ongoing' },
      },
      { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
    );
  } else if (!chatDoc.messages || chatDoc.messages.length === 0) {
    chatDoc = await ChatLogModel.findByIdAndUpdate(
      chatDoc._id,
      {
        $push: { messages: initialTurn },
        $set: {
          chatStatus: 'ongoing',
          ...(ctx.resolvedPageUrl && !sanitizeVisitorPageUrl(chatDoc.pageUrl)
            ? { pageUrl: ctx.resolvedPageUrl }
            : {}),
        },
      },
      { returnDocument: 'after' }
    );
  }

  const populatedChat = chatDoc?._id
    ? await ChatLogModel.findById(chatDoc._id).populate('leadId').lean()
    : null;
  const plainChat = populatedChat
    ? JSON.parse(JSON.stringify(populatedChat))
    : (chatDoc as any)?.toObject
      ? (chatDoc as any).toObject()
      : chatDoc;

  visitorRealtimeBus.publish({
    type: 'CHAT_MESSAGE_ADDED',
    sessionId: ctx.currentSessionId,
    chatId: String(plainChat?._id || ''),
    isInitialGreeting: true,
    latestRole: 'agent',
    latestMessageText: greetingContent,
    chat: plainChat,
    timestamp: new Date().toISOString(),
  });

  return jsonSuccess(
    {
      success: true,
      type: 'record_initial_greeting',
      sessionId: ctx.currentSessionId,
      messages: plainChat?.messages || [initialTurn],
    },
    200,
    ctx.request
  );
}

async function handleMarkSeen(ctx: LiveChatEventDispatchContext) {
  const seenRole: 'visitor' | 'admin' = ctx.body?.role === 'admin' ? 'admin' : 'visitor';
  const now = new Date();
  await connectDB();

  const updateOps: any = {};
  let arrayFilters: any[] = [];

  if (seenRole === 'visitor') {
    updateOps.$set = {
      visitorLastSeenAt: now,
      'messages.$[outbound].seen': true,
      'messages.$[outbound].seenAt': now,
    };
    arrayFilters = [
      {
        'outbound.role': { $in: ['agent', 'admin', 'assistant'] },
        'outbound.seen': { $ne: true },
        'outbound.deliverAt': { $not: { $gt: now } },
      },
    ];
  } else {
    updateOps.$set = {
      adminLastSeenAt: now,
      'messages.$[inbound].seen': true,
      'messages.$[inbound].seenAt': now,
    };
    arrayFilters = [{ 'inbound.role': 'user', 'inbound.seen': { $ne: true } }];
  }

  const targetDoc = await ChatLogModel.findOne({
    senderPsid: ctx.currentSessionId,
    'messages.0': { $exists: true },
  })
    .sort({ updatedAt: -1 })
    .select('_id')
    .lean();

  const updatedChat = targetDoc
    ? await ChatLogModel.findByIdAndUpdate(targetDoc._id, updateOps, {
        arrayFilters,
        returnDocument: 'after',
      }).lean()
    : await ChatLogModel.findOneAndUpdate(
        { senderPsid: ctx.currentSessionId },
        updateOps,
        { arrayFilters, returnDocument: 'after', sort: { updatedAt: -1 } }
      ).lean();

  if (updatedChat && Array.isArray((updatedChat as any).messages) && (updatedChat as any).messages.length > 0) {
    visitorRealtimeBus.publish({
      type: 'CHAT_SEEN',
      sessionId: ctx.currentSessionId,
      chatId: String((updatedChat as any)._id),
      seenRole,
      seenAt: now.toISOString(),
      messages: (updatedChat as any).messages,
      timestamp: now.toISOString(),
    });
  }

  return jsonSuccess(
    {
      success: true,
      type: 'mark_seen',
      sessionId: ctx.currentSessionId,
      seenRole,
      seenAt: now.toISOString(),
    },
    200,
    ctx.request
  );
}

async function handleStayPing(ctx: LiveChatEventDispatchContext) {
  if (isInternalCrmPageUrl(ctx.resolvedPageUrl)) {
    return jsonSuccess({
      success: true,
      type: 'stay_ping',
      sessionId: ctx.currentSessionId,
      recorded: false,
    });
  }

  const stayDurationSeconds = Math.max(
    1,
    Math.min(
      86400,
      Math.round(Number(ctx.body?.stayDurationSeconds ?? ctx.visitor?.stayDurationSeconds ?? 1) || 1)
    )
  );
  const isExit =
    ctx.body?.event === 'page_exit' ||
    ctx.body?.event === 'tab_hidden' ||
    ctx.body?.isExit === true ||
    ctx.body?.isOnline === false ||
    ctx.visitor?.isOnline === false;
  const now = new Date();
  const tabId = typeof ctx.body?.tabId === 'string' ? ctx.body.tabId : undefined;
  const exitReason =
    typeof ctx.body?.exitReason === 'string' && ctx.body.exitReason
      ? ctx.body.exitReason
      : ctx.body?.event === 'tab_hidden'
        ? 'tab_hidden'
        : 'pagehide';
  const hasInteracted = Boolean(ctx.body?.hasInteracted ?? ctx.visitor?.hasInteracted);
  const manualWidgetOpened = Boolean(ctx.body?.manualWidgetOpened ?? ctx.visitor?.widgetOpened);

  const buffered = isExit
    ? await flushVisitorExitImmediately({
        sessionId: ctx.currentSessionId,
        stayDurationSeconds,
        tabId,
        event: ctx.body?.event || 'page_exit',
        exitReason,
        hasInteracted,
        manualWidgetOpened,
        pageUrl: ctx.resolvedPageUrl,
        now,
      })
    : enqueueStayTimeUpdate({
        sessionId: ctx.currentSessionId,
        stayDurationSeconds,
        isOnline: true,
        tabId,
        event: ctx.body?.event,
        exitReason: 'active',
        hasInteracted,
        manualWidgetOpened,
        pageUrl: ctx.resolvedPageUrl,
        now,
      });

  visitorRealtimeBus.publish({
    type: !buffered.isOnline ? 'VISITOR_EXIT' : 'VISITOR_STAY_UPDATE',
    sessionId: ctx.currentSessionId,
    timestamp: now.toISOString(),
    stayDurationSeconds: buffered.stayDurationSeconds,
    isOnline: buffered.isOnline,
    engagementOutcome: buffered.engagementOutcome,
    exitReason: buffered.exitReason,
    hasInteracted: buffered.hasInteracted,
    activeTabCount: buffered.activeTabIds.length,
    pageUrl: ctx.resolvedPageUrl,
  });

  return jsonSuccess(
    {
      success: true,
      type: 'stay_ping',
      sessionId: ctx.currentSessionId,
      stayDurationSeconds: buffered.stayDurationSeconds,
      isOnline: buffered.isOnline,
      engagementOutcome: buffered.engagementOutcome,
      exitReason: buffered.exitReason,
      activeTabCount: buffered.activeTabIds.length,
    },
    200,
    ctx.request
  );
}

async function handlePersistUserMessage(ctx: LiveChatEventDispatchContext) {
  const { normalizedAttachments, incomingText } = normalizeIncomingMessagePayload(ctx.body);
  if (!incomingText && normalizedAttachments.length === 0) {
    return jsonError('Message text or attachment is required', 400, ctx.request);
  }

  const { geoPayload, requestUserAgent } = await ctx.getGeoContext();
  await connectDB();
  await syncVisitorAndMetadata(ctx.currentSessionId, ctx.visitor, ctx.metadata, geoPayload, {
    isVisitorPingOnly: false,
    event: 'user_message',
    userAgent: requestUserAgent,
    brand: ctx.brand,
  });

  const messageId =
    (typeof ctx.body?.mid === 'string' && ctx.body.mid.trim()) ||
    (typeof ctx.body?.id === 'string' && ctx.body.id.trim()) ||
    `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const savedDoc = await appendChatMessage({
    senderPsid: ctx.currentSessionId,
    platform: 'web',
    chatType: 'Live',
    role: 'user',
    content: incomingText,
    mid: messageId,
    ...(normalizedAttachments.length > 0 ? { attachments: normalizedAttachments } : {}),
  });

  await syncVisitorReplySeenAndName(savedDoc, new Date());
  await publishUserMessageSse({
    sessionId: ctx.currentSessionId,
    chatLogId: savedDoc?._id,
    latestMessageText: incomingText,
  });

  return jsonSuccess(
    {
      success: true,
      type: 'persist_user_message',
      sessionId: ctx.currentSessionId,
      chatLogId: String(savedDoc._id),
      mid: messageId,
    },
    200,
    ctx.request
  );
}

async function handleVisitorPing(ctx: LiveChatEventDispatchContext) {
  if (isInternalCrmPageUrl(ctx.resolvedPageUrl)) {
    return jsonSuccess({
      success: true,
      type: 'visitor_ping',
      sessionId: ctx.currentSessionId,
      recorded: false,
      reason: 'internal_crm_dashboard',
    });
  }

  const { clientIp, geo, geoPayload, requestUserAgent } = await ctx.getGeoContext();
  await connectDB();
  const runtimeConfig = await getFastRuntimeConfig();
  const { advisorName: defaultAdvisorName, advisorPersona: defaultAdvisorPersona } =
    resolveAdvisorIdentity(runtimeConfig, undefined, undefined, ctx.brand);

  const eventName = ctx.body?.event || 'page_load';
  const serverNow = new Date();
  const serverDateKeyEst = formatEstDateKey(serverNow);

  if (eventName === 'widget_closed' || eventName === 'widget_opened') {
    const isOpen = eventName === 'widget_opened';
    const isAutoOpen = Boolean(ctx.visitor?.autoOpened || ctx.body?.isAutoOpen);
    const stateChat = await updateVisitorWidgetState({
      sessionId: ctx.currentSessionId,
      isOpen,
      isAutoOpen,
      eventLabel: eventName,
    });
    if (stateChat) {
      return jsonSuccess(
        {
          success: true,
          type: 'visitor_ping',
          sessionId: ctx.currentSessionId,
          recorded: true,
          widgetIsOpen: isOpen,
          widgetState: isOpen ? 'open' : 'minimized',
          serverNowMs: serverNow.getTime(),
          serverDateKeyEst,
        },
        200,
        ctx.request
      );
    }
  }

  const updatedDoc = await syncVisitorAndMetadata(
    ctx.currentSessionId,
    ctx.visitor,
    ctx.metadata,
    geoPayload,
    {
      isVisitorPingOnly: true,
      event: eventName,
      userAgent: requestUserAgent,
      advisorName: defaultAdvisorName,
      advisorPersona: defaultAdvisorPersona,
      brand: ctx.brand,
    }
  );

  if (updatedDoc) {
    enqueueStayTimeUpdate({
      sessionId: ctx.currentSessionId,
      stayDurationSeconds: Number(updatedDoc.stayDurationSeconds) || 1,
      isOnline: true,
      tabId: typeof ctx.visitor?.tabId === 'string' ? ctx.visitor.tabId : undefined,
      hasInteracted: Boolean(ctx.visitor?.hasInteracted),
      manualWidgetOpened: eventName === 'widget_opened' && Boolean(ctx.visitor?.widgetOpened),
      pageUrl: ctx.resolvedPageUrl,
    });
    const plainChat = JSON.parse(JSON.stringify(updatedDoc));
    const vCount = plainChat?.visitCount || plainChat?.rawWebhookPayload?.visitor?.visitCount || 1;
    const pViews = plainChat?.rawWebhookPayload?.visitor?.pageViews || vCount || 1;
    const staySecs =
      plainChat?.stayDurationSeconds || plainChat?.rawWebhookPayload?.visitor?.stayDurationSeconds || 1;

    visitorRealtimeBus.publish({
      type: eventName === 'page_load' && vCount <= 1 && pViews <= 1 ? 'VISITOR_ARRIVED' : 'VISITOR_REVISIT',
      sessionId: ctx.currentSessionId,
      timestamp: serverNow.toISOString(),
      stayDurationSeconds: staySecs,
      visitCount: vCount,
      pageViews: pViews,
      isOnline: true,
      pageUrl: ctx.resolvedPageUrl,
      country: geo.country,
      countryCode: geo.countryCode,
      city: geo.city,
      ip: clientIp,
      chat: plainChat,
    });
  }

  return jsonSuccess(
    {
      success: true,
      type: 'visitor_ping',
      sessionId: ctx.currentSessionId,
      recorded: true,
      country: geo.country,
      countryCode: geo.countryCode,
      city: geo.city || '',
      serverNowMs: serverNow.getTime(),
      serverDateKeyEst,
    },
    200,
    ctx.request
  );
}

async function handleInactivityCheck(ctx: LiveChatEventDispatchContext) {
  const { geoPayload, requestUserAgent } = await ctx.getGeoContext();
  await connectDB();
  await syncVisitorAndMetadata(ctx.currentSessionId, ctx.visitor, ctx.metadata, geoPayload, {
    isVisitorPingOnly: true,
    event: 'inactivity_check',
    userAgent: requestUserAgent,
    brand: ctx.brand,
  });

  const introMsgs = Array.isArray(ctx.body.proactiveMessages)
    ? ctx.body.proactiveMessages
    : Array.isArray(ctx.body.initialAgentMessages)
      ? ctx.body.initialAgentMessages
      : [];
  const checkText = (ctx.body.message || ctx.body.text || 'Are we connected?').trim();

  const step = typeof ctx.body?.step === 'number' ? ctx.body.step : undefined;
  const followUp = parseFollowUpRequest(ctx.body?.followUp);
  const runtimeConfig = await getFastRuntimeConfig();
  const maxCheckIns = runtimeConfig?.sequenceConfig?.maxSilenceCheckIns;
  // Older widgets still cached in browsers send only `step`: keep their text-based rule.
  const gate = followUp
    ? await resolveFollowUpGate({ sessionId: ctx.currentSessionId, followUp, maxSeries: maxCheckIns })
    : (await isIdleMessageBlocked({ sessionId: ctx.currentSessionId, text: checkText, step, maxCheckIns }))
      ? 'blocked'
      : null;

  if (!gate) {
    await persistInactivityCheckMessage({
      sessionId: ctx.currentSessionId,
      checkText,
      proactiveMessages: introMsgs,
      options: Array.isArray(ctx.body?.options) ? ctx.body.options : undefined,
      step,
      mid: followUp
        ? followUpMessageId(followUp.list, followUp.stepId, followUp.list === 'post' && followUp.index === 0)
        : undefined,
    });
  }

  return jsonSuccess({
    success: true,
    blocked: gate === 'blocked',
    skipped: gate === 'skipped',
    type: 'inactivity_check',
    message: checkText,
  });
}

const EVENT_DISPATCH_MAP: Record<string, (ctx: LiveChatEventDispatchContext) => Promise<NextResponse> | NextResponse> = {
  typing_ping: handleTypingPing,
  widget_state: handleWidgetStatePing,
  admin_open_widget: handleAdminOpenWidget,
  record_initial_greeting: handleRecordInitialGreeting,
  mark_seen: handleMarkSeen,
  stay_ping: handleStayPing,
  persist_user_message: handlePersistUserMessage,
  visitor_ping: handleVisitorPing,
  inactivity_check: handleInactivityCheck,
};

/**
 * Dispatches non-LLM POST event pings (typing, widget state, read receipts, stay/visitor beacons, inactivity checks).
 * Returns null if the request should proceed to a full conversational AI turn.
 */
export async function dispatchLiveChatEvent(
  ctx: LiveChatEventDispatchContext
): Promise<NextResponse | null> {
  const type = ctx.body?.type;
  if (type && EVENT_DISPATCH_MAP[type]) {
    return EVENT_DISPATCH_MAP[type](ctx);
  }
  if (ctx.body?.isInactivityCheck) {
    return handleInactivityCheck(ctx);
  }
  return null;
}

