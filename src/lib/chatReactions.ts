import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { sendReactionToMeta } from '@/lib/meta';

/**
 * Standardize Meta reaction identifiers into real Unicode emojis
 */
export function mapMetaReactionToEmoji(rawReaction?: string, rawEmoji?: string): string {
  if (rawEmoji && rawEmoji.trim()) {
    return rawEmoji.trim();
  }
  const normalized = (rawReaction || '').toLowerCase().trim();
  switch (normalized) {
    case 'love':
    case 'heart':
      return '❤️';
    case 'like':
    case 'thumbsup':
    case 'thumb_up':
      return '👍';
    case 'haha':
    case 'laugh':
    case 'funny':
      return '😂';
    case 'wow':
    case 'surprise':
    case 'shock':
      return '😮';
    case 'sad':
    case 'cry':
      return '😢';
    case 'angry':
    case 'mad':
      return '😡';
    case 'care':
      return '🥰';
    default:
      return rawReaction || '👍';
  }
}

export interface ToggleReactionOptions {
  chatId?: string;
  senderPsid?: string;
  platform?: 'messenger' | 'instagram' | 'web';
  mid?: string;
  messageIndex?: number;
  emoji: string;
  by: 'user' | 'admin';
  action?: 'react' | 'unreact';
}

/**
 * Record, update or toggle a reaction on a chat message.
 * Supports Meta incoming webhooks and CRM admin interactive clicks.
 */
export async function recordMessageReaction(options: ToggleReactionOptions): Promise<boolean> {
  const { chatId, senderPsid, platform, mid, messageIndex, emoji, by, action = 'react' } = options;
  if (!emoji) return false;

  await connectDB();

  const filter = chatId
    ? { _id: chatId }
    : { senderPsid, platform: platform || 'messenger' };

  const chat = await ChatLogModel.findOne(filter).sort({ updatedAt: -1 });
  if (!chat || !Array.isArray(chat.messages) || chat.messages.length === 0) {
    return false;
  }

  // 1. Locate message by mid or messageIndex or latest message
  let targetIdx = -1;
  if (mid) {
    targetIdx = chat.messages.findIndex((m: any) => m.mid === mid);
  }
  if (targetIdx === -1 && typeof messageIndex === 'number' && messageIndex >= 0 && messageIndex < chat.messages.length) {
    targetIdx = messageIndex;
  }
  if (targetIdx === -1 && !mid) {
    targetIdx = chat.messages.length - 1;
  }
  const targetMsg: any = targetIdx >= 0 ? chat.messages[targetIdx] : null;

  if (!targetMsg) {
    console.warn(`[Reaction] Could not find message to react to (mid=${mid}, idx=${messageIndex})`);
    return false;
  }

  const nextReactions = Array.isArray(targetMsg.reactions) ? [...targetMsg.reactions] : [];

  const existingIdx = nextReactions.findIndex(
    (r: any) => r.by === by && r.emoji === emoji
  );

  if (action === 'unreact' || (action === 'react' && by === 'admin' && existingIdx >= 0)) {
    // If unreacting, or admin clicking the same reaction again, toggle it off!
    if (existingIdx >= 0) {
      nextReactions.splice(existingIdx, 1);
    }
    // Also notify Meta if admin
    if (by === 'admin' && chat.senderPsid && (chat.platform === 'messenger' || chat.platform === 'instagram') && targetMsg.mid) {
      void sendReactionToMeta(chat.senderPsid, targetMsg.mid, emoji, 'unreact', undefined, chat.platform);
    }
  } else {
    // Replace any previous reaction by the same role with this new one, or add it
    const sameRoleIdx = nextReactions.findIndex((r: any) => r.by === by);
    if (sameRoleIdx >= 0) {
      nextReactions[sameRoleIdx] = {
        emoji,
        by,
        timestamp: new Date(),
      };
    } else {
      nextReactions.push({
        emoji,
        by,
        timestamp: new Date(),
      });
    }

    // Deliver to Meta Graph API if admin reacted
    if (by === 'admin' && chat.senderPsid && (chat.platform === 'messenger' || chat.platform === 'instagram') && targetMsg.mid) {
      void sendReactionToMeta(chat.senderPsid, targetMsg.mid, emoji, 'react', undefined, chat.platform);
    }
  }

  if (targetMsg._id) {
    await ChatLogModel.updateOne(
      { _id: chat._id, 'messages._id': targetMsg._id },
      { $set: { 'messages.$.reactions': nextReactions } }
    );
  } else {
    await ChatLogModel.updateOne(
      { _id: chat._id },
      { $set: { [`messages.${targetIdx}.reactions`]: nextReactions } }
    );
  }
  return true;
}

/**
 * Handle incoming Meta webhook reaction event
 */
export async function recordMetaWebhookReaction(
  webhookEvent: any,
  platform: 'messenger' | 'instagram'
): Promise<void> {
  const reactionObj = webhookEvent.reaction;
  if (!reactionObj) return;

  const senderPsid = webhookEvent.sender?.id;
  const mid = reactionObj.mid;
  const action = (reactionObj.action || 'react') as 'react' | 'unreact';
  const emoji = mapMetaReactionToEmoji(reactionObj.reaction, reactionObj.emoji);

  console.log(
    `❤️ [Meta Reaction Webhook] ${platform}:${senderPsid} ${action}ed "${emoji}" on message mid: ${mid}`
  );

  await recordMessageReaction({
    senderPsid,
    platform,
    mid,
    emoji,
    by: 'user',
    action,
  });
}
