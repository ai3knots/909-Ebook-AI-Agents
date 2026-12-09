import connectDB from '@/lib/mongodb';
import ChatLogModel, { ChatMessageRole, IChatAttachment, IChatLog } from '@/models/ChatLog';

export async function appendChatMessage(options: {
  senderPsid?: string;
  platform?: 'web' | 'messenger' | 'instagram';
  chatType?: 'SMM' | 'Live';
  chatId?: string;
  role: ChatMessageRole;
  content: string;
  attachments?: IChatAttachment[];
  mid?: string;
  reactions?: any[];
  options?: string[];
}): Promise<IChatLog> {
  await connectDB();

  const now = new Date();
  const message: any = {
    role: options.role,
    content: options.content,
    timestamp: now,
  };
  if (options.mid) {
    message.mid = options.mid;
  }
  if (options.reactions && options.reactions.length > 0) {
    message.reactions = options.reactions;
  }
  if (options.attachments && options.attachments.length > 0) {
    message.attachments = options.attachments;
  }
  if (options.options && options.options.length > 0) {
    message.options = options.options;
  }

  if (options.mid) {
    const existingWithMid = await ChatLogModel.findOne({
      ...(options.chatId ? { _id: options.chatId } : { senderPsid: options.senderPsid }),
      'messages.mid': options.mid,
    }).sort({ updatedAt: -1 });
    if (existingWithMid) {
      return existingWithMid;
    }
  }

  const resolvedPlatform = options.platform || 'web';
  const resolvedChatType =
    options.chatType ||
    (resolvedPlatform === 'messenger' || resolvedPlatform === 'instagram' ? 'SMM' : 'Live');
  const filter = options.chatId
    ? { _id: options.chatId }
    : { senderPsid: options.senderPsid };

  const updated = await ChatLogModel.findOneAndUpdate(
    filter,
    {
      $setOnInsert: {
        ...(options.senderPsid ? { senderPsid: options.senderPsid } : {}),
        platform: resolvedPlatform,
        agentEnabled: true,
      },
      $push: { messages: message },
      $set: {
        chatStatus: 'ongoing',
        chatType: resolvedChatType,
        updatedAt: now,
      },
    },
    { upsert: true, returnDocument: 'after', sort: { updatedAt: -1 } }
  );

  return updated!;
}
