import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { appendChatMessage } from '@/lib/chatLog';
import { sendMessageToMeta, sendAttachmentToMeta } from '@/lib/meta';
import { cancelPendingMessengerTurn } from '@/lib/messengerDebounce';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';
import { fail, getErrorMessage, ok } from '@/lib/shared';

export interface AttachmentItem {
  type: 'image' | 'file' | 'audio' | 'video';
  url: string;
  name?: string;
}

export interface AdminReplyOptions {
  chatId: string;
  text: string;
  attachments?: AttachmentItem[];
}

/* -------------------------------------------------------------------------- */
/* Helper Functions: Dispatch & Persistence Modules                          */
/* -------------------------------------------------------------------------- */

/**
 * 1. Cancels any pending AI debounce turn and saves the admin message turn to MongoDB
 */
async function persistAdminTurn(
  chatId: string,
  chat: any,
  text: string,
  attachments: AttachmentItem[] = []
): Promise<void> {
  const senderPsid = chat.senderPsid;
  if (senderPsid) {
    cancelPendingMessengerTurn(senderPsid);
  }

  // Cancel any undelivered AI bubbles currently in the typing/sending window before appending Admin reply
  await ChatLogModel.updateOne(
    { _id: chatId },
    {
      $pull: {
        messages: {
          role: { $in: ['agent', 'assistant'] },
          deliverAt: { $gt: new Date() },
        },
      },
    }
  );

  await appendChatMessage({
    chatId,
    senderPsid,
    platform: chat.platform || 'web',
    chatType: chat.chatType,
    role: 'admin',
    content: text || (attachments.length > 0 ? 'Sent an attachment' : ''),
    attachments: attachments as any,
  });
}

/**
 * 2. Delivers attachments to recipient via Meta Graph API (Messenger or Instagram Direct)
 */
async function deliverAttachmentsToMeta(
  senderPsid: string,
  platform: 'messenger' | 'instagram',
  attachments: AttachmentItem[]
): Promise<void> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');

  for (const att of attachments) {
    const attUrl = att.url.startsWith('http') ? att.url : `${appUrl}${att.url}`;
    if (!attUrl.startsWith('http')) continue;

    try {
      await sendAttachmentToMeta(
        senderPsid,
        attUrl,
        att.type || 'image',
        undefined,
        undefined,
        platform,
        'admin'
      );
    } catch (attErr: unknown) {
      console.error(`Failed delivering attachment to Meta (${platform}):`, getErrorMessage(attErr, String(attErr)));
    }
  }
}

/**
 * 3. Delivers text message to recipient via Meta Graph API
 */
async function deliverTextToMeta(
  senderPsid: string,
  platform: 'messenger' | 'instagram',
  text: string
): Promise<{ success: boolean; error?: string }> {
  const result = await sendMessageToMeta(senderPsid, text, undefined, undefined, platform, 'admin');
  if (!result.success) {
    const errorMsg =
      typeof result.error === 'object'
        ? result.error?.error?.message || result.error?.message || JSON.stringify(result.error)
        : String(result.error);
    console.error(`Meta send failed for ${senderPsid}:`, errorMsg);
    return {
      success: false,
      error: `${platform === 'instagram' ? 'Instagram' : 'Facebook'} delivery failed: ${errorMsg}`,
    };
  }
  return { success: true };
}

/**
 * 4. Dispatches outbound event to external registered webhook callback URL
 */
function dispatchOutboundWebhook(
  callbackUrl: string,
  chatId: string,
  senderPsid?: string,
  text?: string
): void {
  const deliver = async () => {
    try {
      const res = await fetch(callbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'admin_reply',
          sessionId: senderPsid,
          chatId,
          message: {
            role: 'admin',
            content: text || '',
            sender: 'Senior Publishing Consultant',
            timestamp: new Date().toISOString(),
          },
        }),
      });
      if (!res.ok) {
        console.warn(`External app webhook responded with HTTP ${res.status}`);
      }
    } catch (e: unknown) {
      console.error('Failed to deliver reply to external app callbackUrl:', getErrorMessage(e, String(e)));
    }
  };

  try {
    import('next/server')
      .then(({ after }) => {
        if (typeof after === 'function') {
          after(deliver);
        } else {
          void deliver();
        }
      })
      .catch(() => {
        void deliver();
      });
  } catch {
    void deliver();
  }
}

/* -------------------------------------------------------------------------- */
/* Public Service API                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Deliver a live admin reply to a customer:
 * 1. Validates text & attachments.
 * 2. Persists turn to MongoDB ChatLog.
 * 3. Delivers via Meta Graph API if Messenger or Instagram.
 * 4. Dispatches outbound event to external webhook callbackUrl if registered.
 */
export async function deliverAdminReply({ chatId, text, attachments = [] }: AdminReplyOptions) {
  const trimmed = (text || '').trim();
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  if (!trimmed && !hasAttachments) {
    return fail('Message cannot be empty');
  }

  try {
    await connectDB();
    const chat = await ChatLogModel.findById(chatId).select('platform senderPsid chatType rawWebhookPayload');
    if (!chat) {
      return fail('Chat not found');
    }

    const platform = (chat.platform || 'web') as 'messenger' | 'instagram' | 'web';
    const senderPsid = chat.senderPsid;

    // 1. Save turn to MongoDB and cancel AI debounce
    await persistAdminTurn(chatId, chat, trimmed, attachments);
    const updatedChatDoc = await ChatLogModel.findByIdAndUpdate(
      chatId,
      { $set: { agentEnabled: false, chatOutcome: 'Human Takeover' } },
      { returnDocument: 'after' }
    )
      .populate('leadId')
      .lean();

    if (updatedChatDoc && senderPsid) {
      visitorRealtimeBus.publish({
        type: 'CHAT_MESSAGE_ADDED',
        sessionId: senderPsid,
        chatId: String((updatedChatDoc as { _id?: unknown })._id || chatId),
        latestRole: 'admin',
        latestMessageText: trimmed,
        chat: updatedChatDoc as unknown as Record<string, unknown>,
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Deliver via Meta Graph API for social channels
    if (platform === 'messenger' || platform === 'instagram') {
      if (!senderPsid) {
        return {
          success: false,
          error: `Missing ${platform === 'instagram' ? 'Instagram' : 'Messenger'} sender ID`,
        };
      }

      if (hasAttachments) {
        await deliverAttachmentsToMeta(senderPsid, platform, attachments);
      }

      if (trimmed) {
        const textResult = await deliverTextToMeta(senderPsid, platform, trimmed);
        if (!textResult.success) {
          return textResult;
        }
      }
    }

    // 3. Deliver to external app webhook if configured
    const callbackUrl =
      chat.rawWebhookPayload?.metadata?.callbackUrl ||
      chat.rawWebhookPayload?.callbackUrl ||
      chat.rawWebhookPayload?.webhookUrl;

    if (callbackUrl && typeof callbackUrl === 'string' && callbackUrl.startsWith('http')) {
      dispatchOutboundWebhook(callbackUrl, chatId, senderPsid, trimmed);
    }

    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to send message');
  }
}
