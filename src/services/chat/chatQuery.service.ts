import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { sanitizeChatLog, sanitizeChatLogs } from '@/lib/serialize';
import { isEmmaAutoReplyEnabled } from '@/lib/emmaSettings';
import { cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import { getSeenUpTo } from '@/lib/followUp/receipts';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { fail, getErrorMessage, ok, serializeDoc } from '@/lib/shared';

/**
 * Fetch a single chat log by ID with populated Lead if available
 */
export async function fetchChatById(id: string) {
  try {
    await connectDB();
    const chat: any = await ChatLogModel.findById(id).populate('leadId').lean();
    if (!chat) return null;
    if (chat.platform === 'web') {
      chat.lastSeenAt = chat.visitorLastSeenAt || null;
    } else if (!chat.lastSeenAt && chat.senderPsid) {
      chat.lastSeenAt = await getSeenUpTo(chat.senderPsid, chat.platform);
    }
    return sanitizeChatLog(chat);
  } catch (error) {
    console.error('Error fetching chat by ID:', error);
    return null;
  }
}

/**
 * List all historical chat logs with populated lead details and global Emma switch state
 */
export async function listAllChats() {
  try {
    await connectDB();
    const [rawChats, globalEmmaEnabled] = await Promise.all([
      ChatLogModel.find().sort({ updatedAt: -1 }).populate('leadId').lean(),
      isEmmaAutoReplyEnabled(),
    ]);
    return ok({ chats: sanitizeChatLogs(rawChats), globalEmmaEnabled });
  } catch (error: unknown) {
    return { success: false as const, error: getErrorMessage(error, 'Failed to load chats'), chats: [], globalEmmaEnabled: true };
  }
}

/**
 * Fetch live messages and status for a specific chat (used by polling)
 */
export async function fetchChatMessages(chatId: string) {
  try {
    await connectDB();
    const chat: any = await ChatLogModel.findById(chatId)
      .select('messages agentEnabled platform chatType senderPsid chatStatus updatedAt lastSeenAt visitorLastSeenAt rawWebhookPayload')
      .lean();
    if (!chat) {
      return { success: false as const, error: 'Chat not found' };
    }

    let seenUpTo: Date | null = null;
    if (chat.platform === 'web') {
      seenUpTo = chat.visitorLastSeenAt ? new Date(chat.visitorLastSeenAt) : null;
    } else {
      seenUpTo = chat.lastSeenAt ? new Date(chat.lastSeenAt) : null;
      if (!seenUpTo && chat.senderPsid) {
        seenUpTo = await getSeenUpTo(chat.senderPsid, chat.platform);
      }
    }

    return {
      success: true as const,
      messages: (chat.messages || []).map((m: any) => ({
        mid: m.mid || null,
        role: m.role,
        content: m.content,
        options: Array.isArray(m.options) ? m.options : undefined,
        seen: Boolean(m.seen),
        seenAt: m.seenAt ? new Date(m.seenAt).toISOString() : null,
        attachments: Array.isArray(m.attachments)
          ? m.attachments.map((a: any) => ({
              type: a.type || 'image',
              url: a.url || '',
              name: a.name || '',
            }))
          : [],
        reactions: Array.isArray(m.reactions)
          ? m.reactions.map((r: any) => ({
              emoji: r.emoji,
              by: r.by || 'user',
              timestamp: r.timestamp ? new Date(r.timestamp).toISOString() : null,
            }))
          : [],
        timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : null,
      })),
      agentEnabled: chat.agentEnabled !== false,
      globalEmmaEnabled: await isEmmaAutoReplyEnabled(),
      platform: chat.platform || 'web',
      chatType: chat.chatType || ((chat.platform === 'messenger' || chat.platform === 'instagram') ? 'SMM' : 'Live'),
      senderPsid: chat.senderPsid || '',
      chatStatus: chat.chatStatus || 'ongoing',
      lastSeenAt: seenUpTo ? seenUpTo.toISOString() : null,
      visitorInfo: chat.rawWebhookPayload?.visitor || null,
      updatedAt: chat.updatedAt ? new Date(chat.updatedAt).toISOString() : null,
    };
  } catch (error: unknown) {
    return fail(error, 'Failed to load messages');
  }
}

/**
 * Delete a single chat log by ID
 */
export async function deleteChatById(chatId: string) {
  try {
    await connectDB();
    await ChatLogModel.findByIdAndDelete(chatId);
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to delete chat');
  }
}

/**
 * Delete all chat logs
 */
export async function deleteAllChats() {
  try {
    await connectDB();
    await ChatLogModel.deleteMany({});
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to delete all chats');
  }
}

/**
 * Enable or disable Emma auto-reply for an individual chat session
 */
export async function updateChatAgentEnabled(chatId: string, enabled: boolean) {
  try {
    await connectDB();
    const now = new Date();
    const updateDoc: Record<string, any> = {
      $set: {
        agentEnabled: enabled,
        updatedAt: now,
        ...(!enabled ? { chatOutcome: 'Human Takeover' } : {}),
      },
      ...(!enabled
        ? {
            $pull: {
              messages: {
                role: { $in: ['agent', 'assistant'] },
                deliverAt: { $gt: now },
              },
            },
          }
        : {}),
    };
    const chat = await ChatLogModel.findByIdAndUpdate(
      chatId,
      updateDoc,
      { returnDocument: 'after' }
    )
      .populate('leadId')
      .lean();
    if (!chat) {
      return { success: false as const, error: 'Chat not found' };
    }
    if (!enabled && chat.senderPsid) {
      cancelPendingMessengerTurn(chat.senderPsid);
    }
    if (chat.senderPsid) {
      visitorRealtimeBus.publish({
        type: 'CHAT_MESSAGE_ADDED',
        sessionId: chat.senderPsid,
        chatId: chat._id.toString(),
        timestamp: now.toISOString(),
        chat: serializeDoc(chat),
      });
    }
    return ok({ agentEnabled: chat.agentEnabled !== false });
  } catch (error: unknown) {
    return fail(error, 'Failed to update agent setting');
  }
}
