import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { serializeDoc } from '@/lib/shared';
import { canAccessChat } from '@/services/brand/chatBrandGuard';

export interface InboxTranscriptMessage {
  role: 'user' | 'agent' | 'admin' | 'system';
  content: string;
  timestamp?: string;
  deliverAt?: string;
  attachments?: Array<{ type?: string; url: string; name?: string }>;
}

export interface InboxTranscript {
  chatId: string;
  sessionId: string;
  agentEnabled: boolean;
  messages: InboxTranscriptMessage[];
}

/**
 * One chat's transcript for the Live Chats drawer, or null when it doesn't exist or belongs to a
 * brand the signed-in user can't open. Messages scheduled for later (typing delay) are left out
 * until they are delivered, as the visitor sees them.
 */
export async function loadInboxTranscript(chatId: string): Promise<InboxTranscript | null> {
  if (!(await canAccessChat(chatId))) return null;
  await connectDB();
  const chat = await ChatLogModel.findById(chatId)
    .select('senderPsid agentEnabled messages.role messages.content messages.timestamp messages.deliverAt messages.attachments')
    .lean<{ _id: unknown; senderPsid?: string; agentEnabled?: boolean; messages?: InboxTranscriptMessage[] }>();
  if (!chat) return null;
  const now = Date.now();
  const delivered = (chat.messages || []).filter(
    (message) => !message.deliverAt || new Date(message.deliverAt).getTime() <= now
  );
  return {
    chatId: String(chat._id),
    sessionId: chat.senderPsid || '',
    agentEnabled: chat.agentEnabled !== false,
    messages: serializeDoc(delivered),
  };
}
