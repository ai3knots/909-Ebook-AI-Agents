'use server';

import { revalidatePath } from 'next/cache';
import { getSessionUser } from '@/lib/auth';
import { filterAccessibleChatIds } from '@/services/brand/chatBrandGuard';
import type { LiveChatSequenceConfig } from '@/lib/liveChatSequenceConfig';
import type { LiveChatAdvisorPersona } from '@/lib/liveChatAdvisorConfig';
import {
  getLiveChatRuntimeConfig,
  NewLiveChatRuntimeConfig,
  saveLiveChatRuntimeConfig,
} from '@/services/liveChat/runtimeConfig.service';
import { saveLiveChatSequenceConfig } from '@/services/liveChat/sequenceConfig.service';
import {
  cancelScheduledLeadCall,
  deleteLiveChatCalls,
  deleteLiveChatLeads,
  deleteLiveChatSessions,
} from '@/services/liveChat/hubMutations.service';

export type { NewLiveChatRuntimeConfig };

function safeRevalidate(paths: string[]) {
  for (const p of paths) {
    try {
      revalidatePath(p);
    } catch {}
  }
}

export async function getNewLiveChatRuntimeConfig(): Promise<NewLiveChatRuntimeConfig> {
  return getLiveChatRuntimeConfig();
}

export async function saveNewLiveChatRuntimeConfigAction(input: {
  model: string;
  delayEnabled: boolean;
  delaySeconds: number;
  typingSpeedCps?: number;
  bubbleDelaySeconds: number;
  preTypingDelaySeconds?: number;
  inactivitySeconds?: number;
  sequenceConfig?: Partial<LiveChatSequenceConfig>;
  voiceAgentId?: string;
  voiceAgentName?: string;
  outboundPhoneNumberId?: string;
  outboundPhoneNumber?: string;
  advisorPersona?: LiveChatAdvisorPersona;
  advisorName?: string;
  advisorEmail?: string;
  ccEmail?: string;
}) {
  const res = await saveLiveChatRuntimeConfig(input);
  if (res.success) safeRevalidate(['/new-live-chat', '/new-live-chat/settings', '/agent/settings']);
  return res;
}

/** Saves only the chat opening and follow-ups (the Follow-ups page and the settings card). */
export async function saveLiveChatSequenceAction(sequence: Partial<LiveChatSequenceConfig>) {
  // /new-live-chat pages are public in proxy.ts, so this action checks the login itself.
  if (!(await getSessionUser())) return { success: false as const, error: 'Please sign in again.' };
  const res = await saveLiveChatSequenceConfig(sequence);
  if (res.success) safeRevalidate(['/new-live-chat', '/new-live-chat/settings', '/chat-follow-ups']);
  return res;
}

export async function deleteLiveChatSessionsAction(payload: {
  chatIds: string[];
  alsoDeleteLinkedLeadsAndCalls?: boolean;
}) {
  // Only chats of the user's own brands can be deleted.
  const chatIds = await filterAccessibleChatIds(payload.chatIds || []);
  const res = await deleteLiveChatSessions({ ...payload, chatIds });
  if (res.success) safeRevalidate(['/new-live-chat', '/leads']);
  return res;
}

export async function deleteLiveChatCallsAction(payload: {
  callLogIds?: string[];
  scheduledLeadIdsToClear?: string[];
}) {
  const res = await deleteLiveChatCalls(payload);
  if (res.success) safeRevalidate(['/new-live-chat', '/leads']);
  return res;
}

export async function cancelScheduledCallAction(leadId: string) {
  const res = await cancelScheduledLeadCall(leadId);
  if (res.success) safeRevalidate(['/new-live-chat']);
  return res;
}

export async function deleteLiveChatLeadsAction(payload: {
  leadIds: string[];
  alsoDeleteChatsAndCalls?: boolean;
}) {
  const res = await deleteLiveChatLeads(payload);
  if (res.success) safeRevalidate(['/new-live-chat', '/leads']);
  return res;
}
