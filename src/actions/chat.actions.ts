"use server";

import { revalidatePath } from "next/cache";
import * as chatQueryService from "@/services/chat/chatQuery.service";
import * as chatSummaryService from "@/services/chat/chatSummary.service";
import * as chatReplyService from "@/services/chat/chatReply.service";
import * as chatAuthorSyncService from "@/services/chat/chatAuthorSync.service";
import * as emmaChannelService from "@/services/chat/emmaChannel.service";
import { recordMessageReaction } from "@/lib/chatReactions";
import { canAccessChat } from "@/services/brand/chatBrandGuard";
import { fail } from "@/lib/shared";

/* -------------------------------------------------------------------------- */
/* Chat Queries & CRUD Actions                                                */
/* -------------------------------------------------------------------------- */

export async function getChatById(id: string) {
  return chatQueryService.fetchChatById(id);
}

export async function listChatsAction() {
  return chatQueryService.listAllChats();
}

export async function getChatMessages(chatId: string) {
  return chatQueryService.fetchChatMessages(chatId);
}

export async function deleteChatAction(chatId: string) {
  const result = await chatQueryService.deleteChatById(chatId);
  if (result.success) {
    try {
      revalidatePath("/chats");
    } catch {}
  }
  return result;
}

export async function deleteAllChatsAction() {
  const result = await chatQueryService.deleteAllChats();
  if (result.success) {
    try {
      revalidatePath("/chats");
    } catch {}
  }
  return result;
}

export async function setChatAgentEnabled(chatId: string, enabled: boolean) {
  if (!(await canAccessChat(chatId))) return fail("Chat not found");
  return chatQueryService.updateChatAgentEnabled(chatId, enabled);
}

/* -------------------------------------------------------------------------- */
/* AI Intelligence & Summary Actions                                         */
/* -------------------------------------------------------------------------- */

export async function generateChatSummaryAction(chatId: string) {
  const result = await chatSummaryService.generateChatSummary(chatId);
  if (result.success) {
    try {
      revalidatePath(`/chats/${chatId}`);
      revalidatePath("/chats");
    } catch {}
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Outbound Admin Messaging Actions                                          */
/* -------------------------------------------------------------------------- */

export async function sendAdminReply(
  chatId: string,
  text: string,
  attachments?: Array<{ type: 'image' | 'file' | 'audio' | 'video'; url: string; name?: string }>
) {
  if (!(await canAccessChat(chatId))) return fail("Chat not found");
  const result = await chatReplyService.deliverAdminReply({ chatId, text, attachments });
  if (result.success) {
    try {
      revalidatePath(`/chats/${chatId}`);
      revalidatePath("/chats");
      revalidatePath("/new-live-chat");
    } catch {}
  }
  return result;
}

export const sendAdminMessengerReply = sendAdminReply;

/**
 * Toggle an emoji reaction on a message by an admin consultant
 */
export async function toggleMessageReactionAction(options: {
  chatId: string;
  mid?: string;
  messageIndex?: number;
  emoji: string;
}) {
  const success = await recordMessageReaction({
    chatId: options.chatId,
    mid: options.mid,
    messageIndex: options.messageIndex,
    emoji: options.emoji,
    by: 'admin',
    action: 'react',
  });

  if (success) {
    try {
      revalidatePath(`/chats/${options.chatId}`);
    } catch {}
  }
  return { success };
}

/* -------------------------------------------------------------------------- */
/* Author Profiling & Synchronization Actions                                */
/* -------------------------------------------------------------------------- */

export async function syncAllChatAuthorNamesAction() {
  const result = await chatAuthorSyncService.syncAllAuthorNames();
  if (result.success) {
    try {
      revalidatePath("/chats");
    } catch {}
  }
  return result;
}

export async function updateChatAuthorNameAction(chatId: string, newAuthorName: string) {
  const result = await chatAuthorSyncService.updateAuthorName(chatId, newAuthorName);
  if (result.success) {
    try {
      revalidatePath("/chats");
      revalidatePath(`/chats/${chatId}`);
    } catch {}
  }
  return result;
}

export async function syncSingleChatAuthorAction(chatId: string) {
  const result = await chatAuthorSyncService.syncSingleAuthor(chatId);
  if (result.success) {
    try {
      revalidatePath("/chats");
      revalidatePath(`/chats/${chatId}`);
    } catch {}
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Emma Global & Channel Switch Actions                                       */
/* -------------------------------------------------------------------------- */

export async function getEmmaGlobalEnabled() {
  return emmaChannelService.getEmmaGlobalStatus();
}

export async function getEmmaChannelStatus() {
  return emmaChannelService.getEmmaChannelStatus();
}

export async function setEmmaChannelEnabledAction(channel: 'messenger' | 'web' | 'instagram', enabled: boolean) {
  const result = await emmaChannelService.setEmmaChannelStatus(channel, enabled);
  if (result.success) {
    try {
      revalidatePath("/chats");
      revalidatePath("/new-live-chat");
    } catch {}
  }
  return result;
}

export async function setEmmaGlobalEnabled(enabled: boolean) {
  const result = await emmaChannelService.setEmmaGlobalStatus(enabled);
  if (result.success) {
    try {
      revalidatePath("/chats");
      revalidatePath("/new-live-chat");
    } catch {}
  }
  return result;
}
