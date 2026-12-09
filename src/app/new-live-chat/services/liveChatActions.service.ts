import {
  deleteLiveChatSessionsAction,
  deleteLiveChatCallsAction,
  deleteLiveChatLeadsAction,
  cancelScheduledCallAction,
} from '@/actions/newLiveChatHub.actions';
import { setChatAgentEnabled, sendAdminReply } from '@/actions/chat.actions';
import { DeleteModalState, getLeadIdStr } from '../components/types';

/**
 * Triggers an immediate outbound ElevenLabs call to a lead.
 */
export async function dialLeadNowService(lead: any): Promise<{
  success: boolean;
  dialedPhone?: string;
  error?: string;
}> {
  const res = await fetch('/api/calls/initiate-chat-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      leadId: getLeadIdStr(lead) || undefined,
      sessionId: `manual_dial_${Date.now()}`,
      phoneNumber: lead.phoneNumber,
      fullName: `${lead.firstName || ''} ${lead.lastName || ''}`.trim() || 'Author',
      email: lead.email,
      bookTopic: lead.bookTopic,
      writingStage: lead.writingStage,
      callReason: lead.context || 'Follow-up consultation call from live chat',
      channel: 'live',
      triggerSource: 'crm_live_hub_manual_dial',
    }),
  });

  const data = await res.json();
  if (data.success) {
    return {
      success: true,
      dialedPhone: data.dialedPhone || lead.phoneNumber,
    };
  }
  return {
    success: false,
    error: data.error || 'Server error',
  };
}

/**
 * Cancels a single scheduled callback on a lead.
 */
export async function cancelSingleScheduleService(leadId: string) {
  return cancelScheduledCallAction(leadId);
}

/**
 * Cancels multiple scheduled callbacks in bulk.
 */
export async function bulkCancelSchedulesService(leadIds: string[]) {
  return deleteLiveChatCallsAction({
    scheduledLeadIdsToClear: leadIds,
  });
}

/**
 * Toggles AI advisor auto-reply vs. Human Takeover for a chat session.
 */
export async function toggleChatAdvisorService(chatId: string, nextEnabled: boolean) {
  return setChatAgentEnabled(chatId, nextEnabled);
}

export interface AdminReplyAttachment {
  type: 'image' | 'file' | 'audio' | 'video';
  url: string;
  name?: string;
  size?: number;
}

/**
 * Sends a live human consultant reply (with optional image/file attachments) to a website chat session.
 */
export async function sendAdminReplyService(
  chatId: string,
  text: string,
  attachments: AdminReplyAttachment[] = []
) {
  return sendAdminReply(chatId, text, attachments);
}

export interface DeleteServiceOutcome {
  success: boolean;
  error?: string;
  message?: string;
  removedChatIds?: Set<string>;
  removedLeadIds?: Set<string>;
  removedCallIds?: Set<string>;
  clearedScheduleLeadIds?: Set<string>;
  unlinkedLeadIdsFromChats?: Set<string>;
}

/**
 * Executes single or bulk deletion across Chats, Calls, Scheduled Callbacks, or Leads,
 * returning exact ID sets so the client hook can update local React state cleanly.
 */
export async function executeDeleteService(
  deleteModal: DeleteModalState,
  chats: any[]
): Promise<DeleteServiceOutcome> {
  if (deleteModal.mode === 'chats') {
    const targetChatIds = new Set(deleteModal.ids);
    const linkedLeadIdsToRemove = new Set<string>();
    if (deleteModal.cascade) {
      chats.forEach((c) => {
        if (targetChatIds.has(c._id)) {
          const lid = getLeadIdStr(c.leadId);
          if (lid) linkedLeadIdsToRemove.add(lid);
        }
      });
    }

    const res = await deleteLiveChatSessionsAction({
      chatIds: deleteModal.ids,
      alsoDeleteLinkedLeadsAndCalls: deleteModal.cascade,
    });

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to delete chats' };
    }

    return {
      success: true,
      removedChatIds: targetChatIds,
      removedLeadIds: deleteModal.cascade ? linkedLeadIdsToRemove : new Set(),
      message: `Deleted ${res.deletedChats} chat(s)${
        res.deletedLeads ? `, ${res.deletedLeads} lead(s) & ${res.deletedCalls} call(s)` : ''
      }.`,
    };
  }

  if (deleteModal.mode === 'calls') {
    const callLogIds = deleteModal.ids
      .filter((k) => k.startsWith('call_'))
      .map((k) => k.replace(/^call_/, ''));
    const schedLeadIds = deleteModal.ids
      .filter((k) => k.startsWith('sched_'))
      .map((k) => k.replace(/^sched_/, ''));

    const res = await deleteLiveChatCallsAction({
      callLogIds,
      scheduledLeadIdsToClear: schedLeadIds,
    });

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to delete call items' };
    }

    return {
      success: true,
      removedCallIds: new Set(callLogIds),
      clearedScheduleLeadIds: new Set(schedLeadIds),
      message: `Removed ${res.deletedCalls} call log(s)${
        res.clearedSchedules ? ` & cleared ${res.clearedSchedules} scheduled callback(s)` : ''
      }.`,
    };
  }

  if (deleteModal.mode === 'leads') {
    const targetLeadSet = new Set(deleteModal.ids);
    const res = await deleteLiveChatLeadsAction({
      leadIds: deleteModal.ids,
      alsoDeleteChatsAndCalls: deleteModal.cascade,
    });

    if (!res.success) {
      return { success: false, error: res.error || 'Failed to delete leads' };
    }

    return {
      success: true,
      removedLeadIds: targetLeadSet,
      unlinkedLeadIdsFromChats: deleteModal.cascade ? undefined : targetLeadSet,
      message: `Deleted ${res.deletedLeads} lead(s)${
        res.deletedChats ? ` & ${res.deletedChats} chat(s)` : ''
      }.`,
    };
  }

  // mode === 'scheduled'
  const schedLeadIds = deleteModal.ids.map((id) => id.replace(/^sched_/, ''));
  const res = await deleteLiveChatCallsAction({
    scheduledLeadIdsToClear: schedLeadIds,
  });

  if (!res.success) {
    return { success: false, error: res.error || 'Failed to clear scheduled callbacks' };
  }

  return {
    success: true,
    clearedScheduleLeadIds: new Set(schedLeadIds),
    message: `Cleared ${res.clearedSchedules} scheduled callback(s).`,
  };
}

