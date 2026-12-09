'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  DrawerViewType,
  UnifiedDrawerTarget,
  syncAuthoritativeServerTime,
} from '../components/types';
import { resolveUnifiedDrawerData } from '../services/liveChatAnalytics.service';
import { isInternalEmbedUrl, mergeMessagesPreservingSeen } from './chatMergeHelpers';

export function useLiveChatDrawer({
  persistStorageKey,
  chats,
  setChats,
  leadById,
  chatsByLeadId,
  callsByLeadId,
  visitorTypingBySession,
  now,
}: {
  persistStorageKey?: string;
  chats: any[];
  setChats: React.Dispatch<React.SetStateAction<any[]>>;
  leadById: Map<string, any>;
  chatsByLeadId: Map<string, any[]>;
  callsByLeadId: Map<string, any[]>;
  visitorTypingBySession: Record<string, { expiresAt: number; previewText?: string }>;
  now: number;
}) {
  const [drawerTarget, setDrawerTarget] = useState<UnifiedDrawerTarget | null>(null);
  const [drawerView, setDrawerView] = useState<DrawerViewType>('chat');
  const drawerStorageKey = `${persistStorageKey || 'mph_live_chat'}_drawer`;
  const [isDrawerHydrated, setIsDrawerHydrated] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setIsDrawerHydrated(true);
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(drawerStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.drawerTarget && (parsed.drawerTarget.chatId || parsed.drawerTarget.leadId)) {
          setDrawerTarget(parsed.drawerTarget);
        }
        if (parsed?.drawerView) {
          setDrawerView(parsed.drawerView as DrawerViewType);
        }
      }
    } catch {
      // Ignore corrupt drawer storage
    } finally {
      setIsDrawerHydrated(true);
    }
  }, [drawerStorageKey]);

  useEffect(() => {
    if (!isDrawerHydrated || typeof window === 'undefined') return;
    try {
      if (drawerTarget && (drawerTarget.chatId || drawerTarget.leadId)) {
        window.sessionStorage.setItem(
          drawerStorageKey,
          JSON.stringify({ drawerTarget, drawerView })
        );
      } else {
        window.sessionStorage.removeItem(drawerStorageKey);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [drawerStorageKey, isDrawerHydrated, drawerTarget, drawerView]);

  const resolvedDrawer = useMemo(
    () =>
      resolveUnifiedDrawerData(
        drawerTarget,
        chats,
        leadById,
        chatsByLeadId,
        callsByLeadId
      ),
    [drawerTarget, chats, leadById, chatsByLeadId, callsByLeadId]
  );

  const activeDrawerChat = resolvedDrawer?.primaryChat || resolvedDrawer?.chats?.[0];
  const activeDrawerSid = activeDrawerChat?.senderPsid || '';

  // Dual-safety real-time sync strictly while Slide-Over Drawer is open
  useEffect(() => {
    if (!activeDrawerSid) return;
    let cancelled = false;
    const pollActiveChat = async () => {
      try {
        const res = await fetch(
          `/api/new-live-chat?sessionId=${encodeURIComponent(activeDrawerSid)}`
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data?.serverNowMs) syncAuthoritativeServerTime(data.serverNowMs);

        const rawMsgs = Array.isArray(data.rawMessages) ? data.rawMessages : data.messages;
        if (!data.success || !data.exists || !Array.isArray(rawMsgs)) return;

        setChats((prev) =>
          prev.map((c) => {
            if (c.senderPsid !== activeDrawerSid) return c;
            const prevMsgs = Array.isArray(c.messages) ? c.messages : [];
            const mappedMessages = mergeMessagesPreservingSeen(
              prevMsgs,
              rawMsgs.map((m: any) => ({
                mid: m.mid || m.id,
                role: m.role,
                content: m.content ?? m.text ?? '',
                attachments: m.attachments,
                options: m.options,
                seen: m.seen,
                seenAt: m.seenAt,
                reactions: m.reactions,
                timestamp: m.timestamp,
              }))
            );
            if (mappedMessages.length < prevMsgs.length && prevMsgs.length > 0) return c;

            const seenChanged = mappedMessages.some(
              (m: any, i: number) => Boolean(m.seen) !== Boolean(prevMsgs[i]?.seen)
            );
            const unchanged =
              mappedMessages.length === prevMsgs.length &&
              !seenChanged &&
              c.chatOutcome === data.chatOutcome &&
              c.conversationStage === data.conversationStage &&
              c.agentEnabled === data.agentEnabled &&
              (c.rawWebhookPayload?.visitor?.name || '') === (data.visitor?.name || '') &&
              (c.visitorLastSeenAt || '') === (data.visitorLastSeenAt || '');
            if (unchanged) return c;

            return {
              ...c,
              messages: mappedMessages,
              agentEnabled: data.agentEnabled,
              chatOutcome: data.chatOutcome || c.chatOutcome,
              conversationStage: data.conversationStage || c.conversationStage,
              visitorLastSeenAt: data.visitorLastSeenAt || c.visitorLastSeenAt,
              ...(data.visitor
                ? {
                    rawWebhookPayload: {
                      ...(c.rawWebhookPayload || {}),
                      visitor: {
                        ...(c.rawWebhookPayload?.visitor || {}),
                        ...data.visitor,
                        ...(isInternalEmbedUrl(data.visitor.pageUrl) &&
                        !isInternalEmbedUrl(c.rawWebhookPayload?.visitor?.pageUrl)
                          ? { pageUrl: c.rawWebhookPayload?.visitor?.pageUrl }
                          : {}),
                      },
                    },
                  }
                : {}),
            };
          })
        );
      } catch {
        // Non-fatal drawer poll
      }
    };

    // Fetch at once on open (the list holds only a short journey tail), then keep polling.
    void pollActiveChat();
    const timer = setInterval(pollActiveChat, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeDrawerSid, setChats]);

  // Mark visitor messages as seen by admin when drawer opens
  useEffect(() => {
    if (!activeDrawerSid) return;
    try {
      fetch('/api/new-live-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'mark_seen', sessionId: activeDrawerSid, role: 'admin' }),
      }).catch(() => {});
    } catch {
      // Ignore mark_seen error
    }
  }, [activeDrawerSid]);

  const activeTypingSession = activeDrawerSid ? visitorTypingBySession[activeDrawerSid] : undefined;
  const isVisitorTypingInDrawer = Boolean(
    activeTypingSession && (activeTypingSession.expiresAt || 0) > now
  );
  const visitorTypingPreviewInDrawer = isVisitorTypingInDrawer
    ? activeTypingSession?.previewText || ''
    : '';

  const openUnifiedDrawer = (opts: UnifiedDrawerTarget) => {
    setDrawerView(opts.initialView || 'chat');
    setDrawerTarget(opts);
  };

  return {
    drawerTarget,
    setDrawerTarget,
    drawerView,
    setDrawerView,
    resolvedDrawer,
    isVisitorTypingInDrawer,
    visitorTypingPreviewInDrawer,
    openUnifiedDrawer,
  };
}
