'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  MainTabType,
  UnifiedDrawerTarget,
  DeleteModalState,
  getLeadIdStr,
  isRealPhone,
  getAuthoritativeNowMs,
} from '../components/types';
import {
  dialLeadNowService,
  cancelSingleScheduleService,
  bulkCancelSchedulesService,
  executeDeleteService,
  toggleChatAdvisorService,
  sendAdminReplyService,
} from '../services/liveChatActions.service';

export function useLiveChatActions({
  activeTab,
  chats,
  setChats,
  setLeads,
  setCalls,
  filteredChats,
  filteredCalls,
  filteredScheduled,
  filteredLeads,
  drawerTarget,
  setDrawerTarget,
}: {
  activeTab: MainTabType;
  chats: any[];
  setChats: React.Dispatch<React.SetStateAction<any[]>>;
  setLeads: React.Dispatch<React.SetStateAction<any[]>>;
  setCalls: React.Dispatch<React.SetStateAction<any[]>>;
  filteredChats: any[];
  filteredCalls: any[];
  filteredScheduled: any[];
  filteredLeads: any[];
  drawerTarget: UnifiedDrawerTarget | null;
  setDrawerTarget: React.Dispatch<React.SetStateAction<UnifiedDrawerTarget | null>>;
}) {
  const [togglingChatId, setTogglingChatId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [openingWidgetSessionId, setOpeningWidgetSessionId] = useState<string | null>(null);

  const [selectedChatIds, setSelectedChatIds] = useState<Set<string>>(new Set());
  const [selectedCallKeys, setSelectedCallKeys] = useState<Set<string>>(new Set());
  const [selectedScheduledKeys, setSelectedScheduledKeys] = useState<Set<string>>(new Set());
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());

  const [deleteModal, setDeleteModal] = useState<DeleteModalState>({
    open: false,
    mode: 'chats',
    ids: [],
    cascade: false,
  });
  const [isDeleting, setIsDeleting] = useState(false);
  const [reviewDialLeadId, setReviewDialLeadId] = useState<string | null>(null);
  const [isDialing, setIsDialing] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    id: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllIds = (
    ids: string[],
    selectedSet: Set<string>,
    setter: React.Dispatch<React.SetStateAction<Set<string>>>
  ) => {
    const allSelected = ids.length > 0 && ids.every((id) => selectedSet.has(id));
    setter((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const toggleSelectAllFilteredChats = () =>
    toggleAllIds(filteredChats.map((c) => c._id), selectedChatIds, setSelectedChatIds);
  const toggleSelectAllFilteredCalls = () =>
    toggleAllIds(filteredCalls.map((r) => r.rowKey), selectedCallKeys, setSelectedCallKeys);
  const toggleSelectAllFilteredScheduled = () =>
    toggleAllIds(
      filteredScheduled.map((r) => r.rowKey),
      selectedScheduledKeys,
      setSelectedScheduledKeys
    );
  const toggleSelectAllFilteredLeads = () =>
    toggleAllIds(filteredLeads.map((l) => getLeadIdStr(l)), selectedLeadIds, setSelectedLeadIds);

  const clearActiveSelection = () => {
    if (activeTab === 'chats') setSelectedChatIds(new Set());
    if (activeTab === 'calls') setSelectedCallKeys(new Set());
    if (activeTab === 'scheduled') setSelectedScheduledKeys(new Set());
    if (activeTab === 'leads') setSelectedLeadIds(new Set());
  };

  const openBulkDeleteModal = () => {
    if (activeTab === 'chats') {
      setDeleteModal({ open: true, mode: 'chats', ids: Array.from(selectedChatIds), cascade: true });
    } else if (activeTab === 'calls') {
      setDeleteModal({ open: true, mode: 'calls', ids: Array.from(selectedCallKeys), cascade: false });
    } else if (activeTab === 'scheduled') {
      setDeleteModal({
        open: true,
        mode: 'scheduled',
        ids: Array.from(selectedScheduledKeys).map((k) => k.replace(/^sched_/, '')),
        cascade: false,
      });
    } else {
      setDeleteModal({ open: true, mode: 'leads', ids: Array.from(selectedLeadIds), cascade: true });
    }
  };

  const handleDialNow = async (lead: any) => {
    if (!lead || !isRealPhone(lead.phoneNumber)) {
      toast.error('No valid phone number captured for this lead yet.');
      return;
    }
    const leadId = getLeadIdStr(lead);
    setIsDialing(leadId);
    toast.loading(`Dialing ${lead.phoneNumber} via ElevenLabs...`, { id: `dial_${leadId}` });

    try {
      const res = await dialLeadNowService(lead);
      if (res.success) {
        toast.success(`Call initiated! Ringing ${res.dialedPhone}`, { id: `dial_${leadId}` });
        setLeads((prev) =>
          prev.map((item) =>
            getLeadIdStr(item) === leadId
              ? { ...item, callStatus: 'initiating', lastCalledAt: new Date().toISOString() }
              : item
          )
        );
      } else {
        toast.error(`Call trigger failed: ${res.error}`, { id: `dial_${leadId}` });
      }
    } catch (err: any) {
      toast.error(`Dial error: ${err.message}`, { id: `dial_${leadId}` });
    } finally {
      setIsDialing(null);
    }
  };

  const clearLeadScheduleInState = (leadIdsToClear: Set<string>) => {
    setLeads((prev) =>
      prev.map((l) =>
        leadIdsToClear.has(getLeadIdStr(l))
          ? {
              ...l,
              preferredCallbackTime: undefined,
              activeScheduleToken: undefined,
              status: 'new',
              callStatus: 'pending',
            }
          : l
      )
    );
  };

  const handleCancelSingleSchedule = async (leadId: string, authorName: string) => {
    if (!confirm(`Are you sure you want to cancel the scheduled callback for ${authorName}?`)) return;
    const toastId = toast.loading(`Canceling schedule for ${authorName}...`);
    try {
      const res = await cancelSingleScheduleService(leadId);
      if (res.success) {
        toast.success('Schedule canceled and cleared from Inngest.', { id: toastId });
        clearLeadScheduleInState(new Set([leadId]));
      } else {
        toast.error(res.error || 'Failed to cancel schedule.', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || 'Error canceling schedule.', { id: toastId });
    }
  };

  const handleBulkCancelScheduled = async () => {
    const ids = Array.from(selectedScheduledKeys).map((k) => k.replace(/^sched_/, ''));
    if (ids.length === 0) return;
    if (!confirm(`Are you sure you want to cancel ${ids.length} scheduled callback(s)?`)) return;

    const toastId = toast.loading(`Canceling ${ids.length} scheduled callback(s)...`);
    try {
      const res = await bulkCancelSchedulesService(ids);
      if (res.success) {
        toast.success(`Canceled ${res.clearedSchedules} scheduled callback(s).`, { id: toastId });
        clearLeadScheduleInState(new Set(ids));
        setSelectedScheduledKeys(new Set());
      } else {
        toast.error(res.error || 'Failed to cancel schedules.', { id: toastId });
      }
    } catch (err: any) {
      toast.error(err.message || 'Error canceling schedules.', { id: toastId });
    }
  };

  const handleConfirmDelete = async () => {
    if (deleteModal.ids.length === 0) return;
    setIsDeleting(true);

    try {
      const outcome = await executeDeleteService(deleteModal, chats);
      if (!outcome.success) {
        toast.error(outcome.error || 'Delete operation failed');
        return;
      }

      if (outcome.removedChatIds?.size) {
        setChats((prev) => prev.filter((c) => !outcome.removedChatIds!.has(c._id)));
        if (drawerTarget?.chatId && outcome.removedChatIds.has(drawerTarget.chatId)) {
          setDrawerTarget(null);
        }
      }
      if (outcome.removedLeadIds?.size) {
        setLeads((prev) => prev.filter((l) => !outcome.removedLeadIds!.has(getLeadIdStr(l))));
        setCalls((prev) =>
          prev.filter((cl) => !outcome.removedLeadIds!.has(getLeadIdStr(cl.leadId)))
        );
        if (deleteModal.mode === 'leads' && deleteModal.cascade) {
          setChats((prev) =>
            prev.filter((c) => !outcome.removedLeadIds!.has(getLeadIdStr(c.leadId)))
          );
        }
        if (drawerTarget?.leadId && outcome.removedLeadIds.has(drawerTarget.leadId)) {
          setDrawerTarget(null);
        }
      }
      if (outcome.unlinkedLeadIdsFromChats?.size) {
        setChats((prev) =>
          prev.map((c) =>
            outcome.unlinkedLeadIdsFromChats!.has(getLeadIdStr(c.leadId))
              ? { ...c, leadId: null }
              : c
          )
        );
      }
      if (outcome.removedCallIds?.size) {
        setCalls((prev) => prev.filter((cl) => !outcome.removedCallIds!.has(cl._id)));
      }
      if (outcome.clearedScheduleLeadIds?.size) {
        clearLeadScheduleInState(outcome.clearedScheduleLeadIds);
      }

      const pruneIds = (setter: React.Dispatch<React.SetStateAction<Set<string>>>) =>
        setter((prev) => {
          const next = new Set(prev);
          deleteModal.ids.forEach((id) => next.delete(id));
          return next;
        });
      pruneIds(setSelectedChatIds);
      pruneIds(setSelectedCallKeys);
      pruneIds(setSelectedScheduledKeys);
      pruneIds(setSelectedLeadIds);

      toast.success(outcome.message || 'Deleted successfully.');
      setDeleteModal({ open: false, mode: 'chats', ids: [], cascade: false });
    } catch (err: any) {
      toast.error(err.message || 'Delete operation failed');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleAgent = async (chatId: string, currentEnabled: boolean) => {
    try {
      setTogglingChatId(chatId);
      const next = !currentEnabled;
      const nowMs = Date.now();
      setChats((prev) =>
        prev.map((c) => {
          if (c._id !== chatId) return c;
          const filteredMsgs = !next
            ? (c.messages || []).filter(
                (m: any) =>
                  !(
                    (m?.role === 'agent' || m?.role === 'assistant') &&
                    m?.deliverAt &&
                    new Date(m.deliverAt).getTime() > nowMs
                  )
              )
            : c.messages;
          return { ...c, agentEnabled: next, messages: filteredMsgs };
        })
      );
      const res = await toggleChatAdvisorService(chatId, next);
      if (!res.success) {
        setChats((prev) =>
          prev.map((c) => (c._id === chatId ? { ...c, agentEnabled: currentEnabled } : c))
        );
        throw new Error(res.error || 'Failed to update advisor status');
      }
      toast.success(
        next
          ? 'AI auto-reply resumed on this live chat.'
          : 'Human takeover active: AI paused on this live chat.'
      );
    } catch (err: any) {
      toast.error(err.message || 'Failed to toggle AI advisor');
    } finally {
      setTogglingChatId(null);
    }
  };

  const handleSendAdminReply = async (
    chatId: string,
    attachments: Array<{
      type: 'image' | 'file' | 'audio' | 'video';
      url: string;
      name?: string;
      size?: number;
    }> = []
  ) => {
    const text = (replyDraft[chatId] || '').trim();
    if ((!text && attachments.length === 0) || sendingReplyId === chatId) return;

    try {
      setSendingReplyId(chatId);
      const nowIso = new Date(getAuthoritativeNowMs()).toISOString();
      const optimisticMsg = {
        role: 'admin',
        content: text || (attachments.length > 0 ? '[Sent an attachment]' : ''),
        ...(attachments.length > 0 ? { attachments } : {}),
        timestamp: nowIso,
      };

      setChats((prev) =>
        prev.map((c) => {
          if (c._id !== chatId) return c;
          const nowMs = Date.now();
          const remainingMsgs = (c.messages || []).filter(
            (m: any) =>
              !(
                (m?.role === 'agent' || m?.role === 'assistant') &&
                m?.deliverAt &&
                new Date(m.deliverAt).getTime() > nowMs
              )
          );
          return {
            ...c,
            agentEnabled: false,
            messages: [...remainingMsgs, optimisticMsg],
            updatedAt: nowIso,
          };
        })
      );
      setReplyDraft((prev) => ({ ...prev, [chatId]: '' }));

      const res = await sendAdminReplyService(chatId, text, attachments);
      if (!res.success) throw new Error(res.error || 'Failed to send admin reply');
      toast.success('Live reply delivered to visitor!');
    } catch (err: any) {
      toast.error(err.message || 'Failed to send reply');
    } finally {
      setSendingReplyId(null);
    }
  };

  const handleRemoteOpenWidget = async (targetSessionId: string) => {
    if (!targetSessionId) return;
    setOpeningWidgetSessionId(targetSessionId);
    try {
      const res = await fetch('/api/new-live-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'admin_open_widget', sessionId: targetSessionId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send open widget signal');
      }
      toast.success('Open Widget signal sent to visitor!');
    } catch (err: any) {
      toast.error(err?.message || 'Could not trigger remote widget open');
    } finally {
      setOpeningWidgetSessionId(null);
    }
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    window.location.reload();
  };

  const activeSelectionCount =
    activeTab === 'chats'
      ? selectedChatIds.size
      : activeTab === 'calls'
        ? selectedCallKeys.size
        : activeTab === 'scheduled'
          ? selectedScheduledKeys.size
          : selectedLeadIds.size;

  return {
    togglingChatId,
    replyDraft,
    setReplyDraft,
    sendingReplyId,
    openingWidgetSessionId,
    selectedChatIds,
    setSelectedChatIds,
    selectedCallKeys,
    setSelectedCallKeys,
    selectedScheduledKeys,
    setSelectedScheduledKeys,
    selectedLeadIds,
    setSelectedLeadIds,
    deleteModal,
    setDeleteModal,
    isDeleting,
    reviewDialLeadId,
    setReviewDialLeadId,
    isDialing,
    isRefreshing,
    activeSelectionCount,
    toggleSetItem,
    toggleSelectAllFilteredChats,
    toggleSelectAllFilteredCalls,
    toggleSelectAllFilteredScheduled,
    toggleSelectAllFilteredLeads,
    clearActiveSelection,
    openBulkDeleteModal,
    handleDialNow,
    handleCancelSingleSchedule,
    handleBulkCancelScheduled,
    handleConfirmDelete,
    handleToggleAgent,
    handleSendAdminReply,
    handleRemoteOpenWidget,
    handleRefresh,
  };
}
