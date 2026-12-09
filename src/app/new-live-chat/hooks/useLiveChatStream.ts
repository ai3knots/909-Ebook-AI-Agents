'use client';

import { useState, useEffect, useRef } from 'react';
import {
  DrawerViewType,
  UnifiedDrawerTarget,
  getLeadIdStr,
  getVisitorDomain,
  getVisitorCountryBucket,
  getVisitorTrafficDetails,
  syncAuthoritativeServerTime,
  getAuthoritativeNowMs,
  resolveVisitorDisplayName,
} from '../components/types';
import { CallTriggeredAlertData } from '../components/CallTriggeredModal';
import { LiveCenterAlertData } from '../components/LiveActivityCenterToast';
import {
  showVisitorSideCornerToast,
  VisitorCornerAlertPayload,
} from '../components/VisitorSideNotification';
import {
  mergeChatRecord,
  mergeMessagesPreservingSeen,
  playVisitorAlertChime,
} from './chatMergeHelpers';
import type { LiveChatFilterStateRef } from './useLiveChatFilters';

function upsertChatList(prev: any[], incomingChat: any): { next: any[]; isBrandNew: boolean } {
  const idx = prev.findIndex(
    (c) =>
      c._id === incomingChat._id ||
      (incomingChat.senderPsid && c.senderPsid === incomingChat.senderPsid)
  );
  if (idx === -1) return { next: [incomingChat, ...prev], isBrandNew: true };
  const updated = [...prev];
  updated[idx] = mergeChatRecord(updated[idx], incomingChat);
  return { next: updated, isBrandNew: false };
}

function matchesActiveFilters(
  incomingChat: any,
  filterState: LiveChatFilterStateRef
): { matches: boolean; vDomain: string } {
  const vDomain = getVisitorDomain(incomingChat);
  const vBucket = getVisitorCountryBucket(incomingChat);
  const matchesDomain =
    filterState.domainFilter === 'all' ||
    vDomain.toLowerCase() === filterState.domainFilter.toLowerCase();
  const matchesCountry =
    filterState.countryFilter === 'all' ||
    vBucket.toLowerCase() === filterState.countryFilter.toLowerCase();
  return { matches: filterState.liveAlertsEnabled && matchesDomain && matchesCountry, vDomain };
}

export function useLiveChatStream({
  setChats,
  setLeads,
  setNow,
  setDrawerView,
  setDrawerTarget,
  filterStateRef,
}: {
  setChats: React.Dispatch<React.SetStateAction<any[]>>;
  setLeads: React.Dispatch<React.SetStateAction<any[]>>;
  setNow: React.Dispatch<React.SetStateAction<number>>;
  setDrawerView: React.Dispatch<React.SetStateAction<DrawerViewType>>;
  setDrawerTarget: React.Dispatch<React.SetStateAction<UnifiedDrawerTarget | null>>;
  filterStateRef: React.MutableRefObject<LiveChatFilterStateRef>;
}) {
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [callTriggeredAlert, setCallTriggeredAlert] = useState<CallTriggeredAlertData | null>(null);
  const [liveCenterAlert, setLiveCenterAlert] = useState<LiveCenterAlertData | null>(null);
  const [visitorTypingBySession, setVisitorTypingBySession] = useState<
    Record<string, { expiresAt: number; previewText?: string }>
  >({});

  const notifiedChatEpisodeRef = useRef<Map<string, { lastActivityAt: number; visitCount: number }>>(
    new Map()
  );
  const notifiedVisitorCornerKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;

    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const openFromCorner = (info: VisitorCornerAlertPayload) => {
      setDrawerView('chat');
      setDrawerTarget({ chatId: info.chatId, leadId: info.leadId, initialView: 'chat' });
    };

    const handleVisitorArrived = (payload: any) => {
      const incomingChat = payload.chat;
      let isBrandNewInState = false;
      setChats((prev) => {
        const res = upsertChatList(prev, incomingChat);
        isBrandNewInState = res.isBrandNew;
        return res.next;
      });

      const { matches, vDomain } = matchesActiveFilters(incomingChat, filterStateRef.current);
      const visitCount = Number(
        payload.visitCount ||
          incomingChat.visitCount ||
          incomingChat.rawWebhookPayload?.visitor?.visitCount ||
          1
      );
      const cornerKey = `${incomingChat.senderPsid}_visit_${visitCount}`;

      if (
        !matches ||
        !(payload.type === 'VISITOR_ARRIVED' || isBrandNewInState || visitCount > 1) ||
        notifiedVisitorCornerKeysRef.current.has(cornerKey)
      ) {
        return;
      }

      notifiedVisitorCornerKeysRef.current.add(cornerKey);
      if (notifiedVisitorCornerKeysRef.current.size > 300) {
        notifiedVisitorCornerKeysRef.current.clear();
      }

      playVisitorAlertChime();
      const locLabel = [
        incomingChat.city || payload.city,
        incomingChat.country || payload.country || 'Unknown',
      ]
        .filter(Boolean)
        .join(', ');
      const traffic = getVisitorTrafficDetails(incomingChat);
      const titleText =
        visitCount > 1 ? `Returning Visitor (Visit #${visitCount})` : 'New Visitor Landed';

      showVisitorSideCornerToast(
        {
          toastId: `visitor_alert_${cornerKey}`,
          kind: visitCount > 1 ? 'returning_visitor' : 'new_visitor',
          title: titleText,
          locationLabel: locLabel,
          domain: vDomain,
          country: incomingChat.country || payload.country,
          countryCode:
            incomingChat.countryCode || incomingChat.rawWebhookPayload?.visitor?.countryCode,
          adsTag: traffic.isGoogleAds ? '🎯 Ads' : '',
          sessionId: incomingChat.senderPsid,
          chatId: incomingChat._id ? String(incomingChat._id) : undefined,
          leadId: incomingChat.leadId ? String(incomingChat.leadId) : undefined,
        },
        openFromCorner
      );

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new Notification(titleText, {
            body: `${locLabel} • ${vDomain}`,
            tag: `visitor_${incomingChat.senderPsid}`,
          });
        } catch {
          // Ignore browser notification failure
        }
      }
    };

    const handleVisitorStayOrExit = (payload: any) => {
      const sid = payload.sessionId;
      const newStay = Number(payload.stayDurationSeconds) || 1;
      const onlineFlag = payload.type !== 'VISITOR_EXIT' && payload.isOnline !== false;
      const ts = payload.timestamp || new Date(getAuthoritativeNowMs()).toISOString();

      setChats((prev) =>
        prev.map((c) => {
          if (c.senderPsid !== sid) return c;
          const prevStay = Number(
            c.stayDurationSeconds || c.rawWebhookPayload?.visitor?.stayDurationSeconds || 0
          );
          const mergedStay = Math.max(prevStay, newStay);
          return {
            ...c,
            stayDurationSeconds: mergedStay,
            lastSeenAt: ts,
            rawWebhookPayload: {
              ...(c.rawWebhookPayload || {}),
              visitor: {
                ...(c.rawWebhookPayload?.visitor || {}),
                stayDurationSeconds: mergedStay,
                lastSeenAt: ts,
                isOnline: onlineFlag,
                ...(payload.engagementOutcome
                  ? { engagementOutcome: payload.engagementOutcome }
                  : {}),
                ...(payload.exitReason ? { exitReason: payload.exitReason } : {}),
                ...(payload.hasInteracted !== undefined
                  ? { hasInteracted: payload.hasInteracted }
                  : {}),
                ...(payload.activeTabCount !== undefined
                  ? { activeTabCount: payload.activeTabCount }
                  : {}),
              },
            },
          };
        })
      );
    };

    const handleChatMessageAdded = (payload: any) => {
      const incomingChat = payload.chat;
      if (payload.sessionId) {
        setVisitorTypingBySession((prev) => {
          if (!prev[payload.sessionId]) return prev;
          const next = { ...prev };
          delete next[payload.sessionId];
          return next;
        });
      }
      setChats((prev) => upsertChatList(prev, incomingChat).next);

      if (payload.lead && payload.lead._id) {
        setLeads((prev) => {
          const idx = prev.findIndex((l) => getLeadIdStr(l) === String(payload.lead._id));
          if (idx === -1) return [payload.lead, ...prev];
          const next = [...prev];
          next[idx] = { ...next[idx], ...payload.lead };
          return next;
        });
      }

      const { matches, vDomain } = matchesActiveFilters(incomingChat, filterStateRef.current);
      const isGreetingConnect = Boolean(payload.isInitialGreeting);
      const isCustomerReply = Boolean(payload.isVisitorReply) || payload.latestRole === 'user';
      if (!matches || !(isGreetingConnect || isCustomerReply)) return;

      const msgs = Array.isArray(incomingChat.messages) ? incomingChat.messages : [];
      const userMsgCount = msgs.filter((m: any) => m?.role === 'user').length;
      const visitCount = Number(
        payload.visitCount ||
          incomingChat.visitCount ||
          incomingChat.rawWebhookPayload?.visitor?.visitCount ||
          1
      );
      const nowMs = getAuthoritativeNowMs();
      const sid = String(payload.sessionId || incomingChat.senderPsid || '');
      const prevEpisode = notifiedChatEpisodeRef.current.get(sid);
      const prevMsgRawTs = msgs.length >= 2 ? msgs[msgs.length - 2]?.timestamp : null;
      const prevMsgMs = prevMsgRawTs ? new Date(prevMsgRawTs).getTime() : 0;
      const INACTIVITY_RETURN_MS = 5 * 60 * 1000;

      const isNewStartEpisode = !prevEpisode
        ? isGreetingConnect ||
          userMsgCount <= 1 ||
          visitCount > 1 ||
          !prevMsgMs ||
          Number.isNaN(prevMsgMs) ||
          nowMs - prevMsgMs >= INACTIVITY_RETURN_MS
        : false;

      const isReturnEpisode = Boolean(
        prevEpisode &&
          (visitCount > prevEpisode.visitCount ||
            nowMs - prevEpisode.lastActivityAt >= INACTIVITY_RETURN_MS)
      );

      notifiedChatEpisodeRef.current.set(sid, { lastActivityAt: nowMs, visitCount });
      if (notifiedChatEpisodeRef.current.size > 300) {
        const firstKey = notifiedChatEpisodeRef.current.keys().next().value;
        if (firstKey) notifiedChatEpisodeRef.current.delete(firstKey);
      }

      if (!isNewStartEpisode && !isReturnEpisode) return;

      playVisitorAlertChime();
      const leadObj = payload.lead || incomingChat.leadId;
      const kind =
        isReturnEpisode || (visitCount > 1 && userMsgCount > 0) ? 'chat_returned' : 'chat_started';

      setLiveCenterAlert({
        id: `${sid}_${kind}_${nowMs}`,
        kind,
        sessionId: sid,
        chatId: incomingChat._id ? String(incomingChat._id) : undefined,
        leadId: getLeadIdStr(leadObj) || getLeadIdStr(incomingChat.leadId) || undefined,
        visitorName: resolveVisitorDisplayName(incomingChat, leadObj),
        country: incomingChat.country || incomingChat.rawWebhookPayload?.visitor?.country,
        countryCode:
          incomingChat.countryCode || incomingChat.rawWebhookPayload?.visitor?.countryCode,
        city: incomingChat.city || incomingChat.rawWebhookPayload?.visitor?.city,
        domain: vDomain,
        previewText:
          payload.latestMessageText || incomingChat.messages?.[msgs.length - 1]?.content || '',
        timestamp: payload.timestamp || new Date(getAuthoritativeNowMs()).toISOString(),
      });
    };

    const handleWidgetStateChanged = (payload: any) => {
      const incomingChat = payload.chat;
      setChats((prev) => {
        const idx = prev.findIndex(
          (c) =>
            c.senderPsid === payload.sessionId ||
            (incomingChat?._id && c._id === incomingChat._id)
        );
        if (idx === -1) return incomingChat ? [incomingChat, ...prev] : prev;
        const updated = [...prev];
        const merged = mergeChatRecord(updated[idx], incomingChat);
        updated[idx] = {
          ...merged,
          rawWebhookPayload: {
            ...(merged.rawWebhookPayload || {}),
            visitor: {
              ...(merged.rawWebhookPayload?.visitor || {}),
              widgetIsOpen: Boolean(payload.widgetIsOpen),
              widgetState: payload.widgetState || (payload.widgetIsOpen ? 'open' : 'minimized'),
              widgetStateUpdatedAt: payload.timestamp || new Date().toISOString(),
            },
          },
        };
        return updated;
      });

      if (!payload.widgetIsOpen || !incomingChat) return;
      const { matches, vDomain } = matchesActiveFilters(incomingChat, filterStateRef.current);
      if (!matches) return;

      const visitCount = Number(
        incomingChat.visitCount || incomingChat.rawWebhookPayload?.visitor?.visitCount || 1
      );
      const cornerKey = `${payload.sessionId}_widget_${visitCount}`;
      const recentEpisode = notifiedChatEpisodeRef.current.get(payload.sessionId);
      const chatJustStarted = Boolean(
        recentEpisode && getAuthoritativeNowMs() - recentEpisode.lastActivityAt < 10000
      );
      if (chatJustStarted || notifiedVisitorCornerKeysRef.current.has(cornerKey)) return;

      notifiedVisitorCornerKeysRef.current.add(cornerKey);
      if (notifiedVisitorCornerKeysRef.current.size > 300) {
        notifiedVisitorCornerKeysRef.current.clear();
      }

      playVisitorAlertChime();
      const locLabel = [
        incomingChat.city || incomingChat.rawWebhookPayload?.visitor?.city,
        incomingChat.country || incomingChat.rawWebhookPayload?.visitor?.country || 'Unknown',
      ]
        .filter(Boolean)
        .join(', ');
      const traffic = getVisitorTrafficDetails(incomingChat);

      showVisitorSideCornerToast(
        {
          toastId: `visitor_widget_${cornerKey}`,
          kind: 'widget_opened',
          title: 'Visitor Opened Widget',
          locationLabel: locLabel,
          domain: vDomain,
          country: incomingChat.country || incomingChat.rawWebhookPayload?.visitor?.country,
          countryCode:
            incomingChat.countryCode || incomingChat.rawWebhookPayload?.visitor?.countryCode,
          adsTag: traffic.isGoogleAds ? '🎯 Ads' : '',
          sessionId: payload.sessionId,
          chatId: incomingChat._id ? String(incomingChat._id) : undefined,
          leadId: getLeadIdStr(incomingChat.leadId) || undefined,
        },
        openFromCorner
      );
    };

    const handleCallTriggered = (payload: any) => {
      if (payload.chat) {
        setChats((prev) => upsertChatList(prev, payload.chat).next);
      } else if (payload.sessionId) {
        setChats((prev) =>
          prev.map((c) =>
            c.senderPsid === payload.sessionId
              ? {
                  ...c,
                  chatOutcome: 'Call Triggered',
                  lastCallTriggeredAt: payload.timestamp || new Date().toISOString(),
                }
              : c
          )
        );
      }

      setCallTriggeredAlert({
        isOpen: true,
        authorName: payload.callDetails?.leadName || 'Author',
        phoneNumber: payload.callDetails?.phoneNumber || '',
        advisorName: payload.callDetails?.advisorName || 'Advisor',
        bookTopic: payload.callDetails?.bookTopic || '',
        timestamp: payload.timestamp || new Date().toISOString(),
        sessionId: payload.sessionId,
        chatId: payload.chatId,
      });
    };

    const connectSse = () => {
      try {
        es = new EventSource('/api/new-live-chat/stream');
        es.onopen = () => setSseConnected(true);
        es.onerror = () => {
          setSseConnected(false);
          if (es) {
            es.close();
            es = null;
          }
          reconnectTimer = setTimeout(connectSse, 4000);
        };
        es.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.timestamp) {
              syncAuthoritativeServerTime(payload.timestamp);
              setNow(getAuthoritativeNowMs());
            }
            if (!payload || payload.type === 'CONNECTED') {
              setSseConnected(true);
              return;
            }
            if (
              (payload.type === 'VISITOR_ARRIVED' || payload.type === 'VISITOR_REVISIT') &&
              payload.chat
            ) {
              handleVisitorArrived(payload);
            } else if (
              payload.type === 'VISITOR_STAY_UPDATE' ||
              payload.type === 'VISITOR_EXIT'
            ) {
              handleVisitorStayOrExit(payload);
            } else if (payload.type === 'CHAT_MESSAGE_ADDED' && payload.chat) {
              handleChatMessageAdded(payload);
            } else if (payload.type === 'WIDGET_STATE_CHANGED' && payload.sessionId) {
              handleWidgetStateChanged(payload);
            } else if (payload.type === 'VISITOR_TYPING' && payload.sessionId) {
              setVisitorTypingBySession((prev) => {
                const next = { ...prev };
                if (payload.isTyping === false) {
                  delete next[payload.sessionId];
                } else {
                  next[payload.sessionId] = {
                    expiresAt: getAuthoritativeNowMs() + 6000,
                    previewText: payload.previewText || '',
                  };
                }
                return next;
              });
            } else if (
              payload.type === 'CHAT_SEEN' &&
              payload.sessionId &&
              Array.isArray(payload.messages) &&
              payload.messages.length > 0
            ) {
              setChats((prev) =>
                prev.map((c) => {
                  if (c.senderPsid !== payload.sessionId) return c;
                  return {
                    ...c,
                    messages: mergeMessagesPreservingSeen(c.messages || [], payload.messages),
                    ...(payload.seenRole === 'visitor' && payload.seenAt
                      ? { visitorLastSeenAt: payload.seenAt }
                      : {}),
                  };
                })
              );
            } else if (payload.type === 'CALL_TRIGGERED') {
              handleCallTriggered(payload);
            }
          } catch {
            // Ignore malformed SSE message
          }
        };
      } catch {
        // Ignore EventSource error
      }
    };

    connectSse();

    return () => {
      if (es) es.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [filterStateRef, setChats, setDrawerTarget, setDrawerView, setLeads, setNow]);

  return {
    sseConnected,
    callTriggeredAlert,
    setCallTriggeredAlert,
    liveCenterAlert,
    setLiveCenterAlert,
    visitorTypingBySession,
  };
}
