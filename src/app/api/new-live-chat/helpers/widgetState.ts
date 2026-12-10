import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { appendChatMessage } from '@/lib/chatLog';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { isEmmaChannelEnabled } from '@/lib/emmaSettings';
import { canSendSilenceCheckIn, canStartFollowUpSeries } from '@/lib/liveChatCheckInRules';
import type { FollowUpKind, FollowUpList } from '@/lib/liveChatFollowUpSteps';

void LeadModel;

export type WidgetVisualState = 'open' | 'minimized';

/**
 * Atomically persists live widget open/minimized state and publishes a 0ms SSE update.
 */
export async function updateVisitorWidgetState(params: {
  sessionId: string;
  isOpen: boolean;
  isAutoOpen?: boolean;
  eventLabel?: string;
}) {
  const { sessionId, isOpen, isAutoOpen = false, eventLabel } = params;
  if (!sessionId) return null;

  await connectDB();
  const now = new Date();
  const widgetState: WidgetVisualState = isOpen ? 'open' : 'minimized';

  const setFields: Record<string, unknown> = {
    'rawWebhookPayload.visitor.widgetIsOpen': isOpen,
    'rawWebhookPayload.visitor.widgetState': widgetState,
    'rawWebhookPayload.visitor.widgetStateUpdatedAt': now.toISOString(),
    'rawWebhookPayload.visitor.lastSeenAt': now.toISOString(),
    'rawWebhookPayload.visitor.isOnline': true,
    lastSeenAt: now,
  };

  if (isOpen) {
    setFields['rawWebhookPayload.visitor.widgetOpened'] = true;
    setFields['rawWebhookPayload.visitor.autoOpened'] = isAutoOpen;
  }

  const timelineEventName =
    eventLabel || (isOpen ? (isAutoOpen ? 'widget_auto_opened' : 'widget_opened') : 'widget_minimized');

  const updatedChat = await ChatLogModel.findOneAndUpdate(
    { senderPsid: sessionId },
    {
      $set: setFields,
      $push: {
        'rawWebhookPayload.visitor.visitorTimeline': {
          $each: [
            {
              event: timelineEventName,
              timestamp: now.toISOString(),
            },
          ],
          $slice: -30,
        },
      },
    },
    { returnDocument: 'after', sort: { updatedAt: -1 } }
  )
    .populate('leadId')
    .lean();

  if (updatedChat) {
    const plainChat = JSON.parse(JSON.stringify(updatedChat));
    visitorRealtimeBus.publish({
      type: 'WIDGET_STATE_CHANGED',
      sessionId,
      chatId: String(plainChat._id),
      timestamp: now.toISOString(),
      isOnline: true,
      widgetIsOpen: isOpen,
      widgetState,
      chat: plainChat,
    });
    return plainChat;
  }

  return null;
}

/**
 * Records a remote "Open Widget" admin command and pushes it to the visitor's session-scoped SSE stream.
 */
export async function dispatchAdminOpenWidgetCommand(sessionId: string) {
  if (!sessionId) return null;

  await connectDB();
  const now = new Date();
  const commandId = `open_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const updatedChat = await ChatLogModel.findOneAndUpdate(
    { senderPsid: sessionId },
    {
      $set: {
        'rawWebhookPayload.visitor.remoteOpenCommandId': commandId,
        'rawWebhookPayload.visitor.remoteOpenRequestedAt': now.toISOString(),
      },
      $push: {
        'rawWebhookPayload.visitor.visitorTimeline': {
          $each: [
            {
              event: 'admin_remote_open_widget',
              timestamp: now.toISOString(),
            },
          ],
          $slice: -30,
        },
      },
    },
    { returnDocument: 'after', sort: { updatedAt: -1 } }
  ).lean();

  visitorRealtimeBus.publish({
    type: 'ADMIN_OPEN_WIDGET',
    sessionId,
    chatId: updatedChat ? String((updatedChat as any)._id) : undefined,
    commandId,
    timestamp: now.toISOString(),
  });

  return {
    commandId,
    requestedAt: now.toISOString(),
    foundSession: Boolean(updatedChat),
  };
}

/**
 * True when a nudge must not be saved: sales has taken over (or the web bot is off),
 * or a silence check-in (step 1) is over the cap or follows an ignored one.
 */
export async function isIdleMessageBlocked(params: {
  sessionId: string;
  text: string;
  step?: number;
  maxCheckIns?: number;
}) {
  const { sessionId, text, step, maxCheckIns } = params;
  await connectDB();
  const [webBotOn, chat] = await Promise.all([
    isEmmaChannelEnabled('web'),
    ChatLogModel.findOne({ senderPsid: sessionId })
      .sort({ updatedAt: -1 })
      .select('agentEnabled messages')
      .lean(),
  ]);
  if (!webBotOn || chat?.agentEnabled === false) return true;
  return step === 1 && !canSendSilenceCheckIn(chat?.messages || [], text, maxCheckIns);
}

export interface FollowUpRequest {
  list: FollowUpList;
  index: number;
  stepId: string;
  kind: FollowUpKind;
}

/** Reads the widget's `followUp` field; null for older widgets that send only `step`. */
export function parseFollowUpRequest(raw: unknown): FollowUpRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.list !== 'pre' && r.list !== 'post') return null;
  const stepId = typeof r.stepId === 'string' ? r.stepId.trim().slice(0, 80) : '';
  if (!stepId) return null;
  return {
    list: r.list,
    index: typeof r.index === 'number' && r.index >= 0 ? Math.floor(r.index) : 0,
    stepId,
    kind: r.kind === 'contact_ask' ? 'contact_ask' : 'message',
  };
}

/**
 * Decides a follow-up from the step list:
 *  - 'blocked': sales took over / the web bot is off, or a new quiet spell is over the cap;
 *  - 'skipped': a contact ask while the lead is already saved (the next step may still go);
 *  - null: send it.
 */
export async function resolveFollowUpGate(params: {
  sessionId: string;
  followUp: FollowUpRequest;
  maxSeries?: number;
}): Promise<'blocked' | 'skipped' | null> {
  const { sessionId, followUp, maxSeries } = params;
  await connectDB();
  const [webBotOn, chat] = await Promise.all([
    isEmmaChannelEnabled('web'),
    ChatLogModel.findOne({ senderPsid: sessionId })
      .sort({ updatedAt: -1 })
      .select('agentEnabled leadId messages.role messages.mid')
      .lean(),
  ]);
  if (!webBotOn || chat?.agentEnabled === false) return 'blocked';
  if (followUp.list === 'post' && followUp.index === 0 && !canStartFollowUpSeries(chat?.messages || [], maxSeries)) {
    return 'blocked';
  }
  if (followUp.kind === 'contact_ask' && chat?.leadId) return 'skipped';
  return null;
}

/**
 * Idempotently persists sequential inactivity prompts (Step 1, 2, 3) with optional quick-reply options.
 */
export async function persistInactivityCheckMessage(params: {
  sessionId: string;
  checkText: string;
  proactiveMessages?: Array<{ role?: string; content?: string; text?: string }>;
  options?: string[];
  step?: number;
  /** Message id to store; set for follow-ups from the step list (caps and dedupe use it). */
  mid?: string;
}) {
  const { sessionId, checkText, proactiveMessages = [], options, step } = params;
  const trimmedText = checkText.trim();
  if (!sessionId || !trimmedText) return null;

  await connectDB();
  const existingCheck = await ChatLogModel.findOne({ senderPsid: sessionId })
    .sort({ updatedAt: -1 })
    .select('messages')
    .lean();

  if (
    proactiveMessages.length > 0 &&
    (!existingCheck || !existingCheck.messages || existingCheck.messages.length === 0)
  ) {
    for (const pMsg of proactiveMessages) {
      const pContent = (pMsg.content || pMsg.text || '').trim();
      if (pContent) {
        await appendChatMessage({
          senderPsid: sessionId,
          platform: 'web',
          chatType: 'Live',
          role: 'agent',
          content: pContent,
        });
      }
    }
  }

  const latestAfterIntro = await ChatLogModel.findOne({ senderPsid: sessionId })
    .sort({ updatedAt: -1 })
    .select('messages')
    .lean();
  const msgs = Array.isArray(latestAfterIntro?.messages) ? latestAfterIntro.messages : [];
  const lastMsgContent = msgs.length ? msgs[msgs.length - 1]?.content?.trim() : '';

  let lastUserIdx = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i]?.role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  const alreadySentSinceLastUser = msgs
    .slice(lastUserIdx + 1)
    .some((m: any) => (m?.content || '').trim() === trimmedText);

  if (lastMsgContent === trimmedText || alreadySentSinceLastUser) {
    return null;
  }

  const mid = params.mid || (step ? `inact_step_${step}_${Date.now()}` : `inact_${Date.now()}`);
  const inactivityChat = await appendChatMessage({
    senderPsid: sessionId,
    platform: 'web',
    chatType: 'Live',
    role: 'agent',
    content: trimmedText,
    mid,
    ...(Array.isArray(options) && options.length > 0 ? { options } : {}),
  });

  if (inactivityChat) {
    const populatedInactivity = await ChatLogModel.findById(inactivityChat._id)
      .populate('leadId')
      .lean();
    visitorRealtimeBus.publish({
      type: 'CHAT_MESSAGE_ADDED',
      sessionId,
      chatId: String(inactivityChat._id),
      latestRole: 'agent',
      latestMessageText: trimmedText,
      timestamp: new Date().toISOString(),
      chat: JSON.parse(JSON.stringify(populatedInactivity || inactivityChat)),
    });
  }

  return inactivityChat;
}
