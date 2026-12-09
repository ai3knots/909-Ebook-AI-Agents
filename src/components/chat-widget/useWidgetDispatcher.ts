'use client';

import { useEffect, useRef } from 'react';
import {
  computeReplyWaitMs,
  formatShortTimeNow,
  getVisitorContext,
  isScheduleConfirmationText,
  safeStorage,
} from './widgetBrowserHelpers';
import { QUICK_REPLY_WAIT_MS, scheduleBurst, typingWaitMs, type BurstState } from './burstTimer';
import type { ActiveCallBannerState, Message, WidgetAttachment } from './types';
import type { WidgetSyncSharedRefs } from './useWidgetSync';

const WAIT_INTENT_RE =
  /\b(in a while|in while|give me a (min|minute|sec|second|moment)|wait a (sec|second|min|minute|moment)|hold on|just a second|just a min|let me check|let me find|looking for it|taking a minute|finding it|brb|be right back)\b/i;

const TAKE_TIME_RE =
  /\b(take your time|whenever you('re| are) ready|no rush|take all the time)\b/i;

export function useWidgetDispatcher({
  apiEndpoint,
  sessionId,
  messages,
  setMessages,
  inputValue,
  setInputValue,
  pendingAttachments,
  setPendingAttachments,
  inputRef,
  setIsLoading,
  setIsAgentTyping,
  setAgentEnabled,
  setActiveCallBanner,
  refs,
  isWaitingForUserRef,
  inactivityTimerRef,
  clearAllSequenceTimers,
  resetInactivityTimer,
  startInactivityTimer,
  emitVisitorTyping,
  notifyIncomingAgentMessage,
  markSeenByVisitor,
  syncMessagesRef,
}: {
  apiEndpoint: string;
  sessionId: string;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  inputValue: string;
  setInputValue: React.Dispatch<React.SetStateAction<string>>;
  pendingAttachments: WidgetAttachment[];
  setPendingAttachments: React.Dispatch<React.SetStateAction<WidgetAttachment[]>>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsAgentTyping: React.Dispatch<React.SetStateAction<boolean>>;
  setAgentEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveCallBanner: React.Dispatch<React.SetStateAction<ActiveCallBannerState | null>>;
  refs: WidgetSyncSharedRefs;
  isWaitingForUserRef: React.MutableRefObject<boolean>;
  inactivityTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  clearAllSequenceTimers: () => void;
  resetInactivityTimer: () => void;
  startInactivityTimer: () => void;
  emitVisitorTyping: (text?: string, forceStop?: boolean) => void;
  notifyIncomingAgentMessage: (msgText?: string) => void;
  markSeenByVisitor: () => void;
  syncMessagesRef: React.MutableRefObject<(sid: string) => void>;
}) {
  const processQueueRef = useRef<() => void>(() => {});
  const burstRef = useRef<BurstState>({ firstQueuedAt: null });
  const waitForMore = (quietMs?: number) => scheduleBurst(refs, burstRef.current, () => processQueueRef.current(), quietMs);

  const checkCancelledOrTakeoverOnServer = async (expectedBubbleText: string): Promise<boolean> => {
    try {
      const checkRes = await fetch(
        `${apiEndpoint}?sessionId=${encodeURIComponent(sessionId)}`,
        { cache: 'no-store' }
      );
      if (!checkRes.ok) return false;
      const checkData = await checkRes.json();
      if (checkData.agentEnabled === false || checkData.humanTakeover === true) {
        setAgentEnabled(false);
        return true;
      }
      if (Array.isArray(checkData.rawMessages) && checkData.rawMessages.length > 0) {
        const stillExists = checkData.rawMessages.some(
          (m: any) =>
            m.role === 'agent' &&
            String(m.content || m.text || '').trim() === expectedBubbleText.trim()
        );
        if (!stillExists) return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const waitWithTakeoverCheck = async (
    totalWaitMs: number,
    expectedBubbleText: string
  ): Promise<boolean> => {
    let remaining = Math.max(totalWaitMs, 0);
    while (remaining > 0) {
      const sliceMs = Math.min(remaining, 1200);
      await new Promise((resolve) => setTimeout(resolve, sliceMs));
      remaining -= sliceMs;
      if (await checkCancelledOrTakeoverOnServer(expectedBubbleText)) return true;
    }
    return false;
  };

  const startOutboundCallMonitor = (targetSid: string, dialedPhone: string) => {
    setActiveCallBanner({ isCalling: true, phone: dialedPhone });
    let pollCount = 0;
    if (refs.callMonitorTimerRef.current) {
      clearInterval(refs.callMonitorTimerRef.current);
      refs.callMonitorTimerRef.current = null;
    }
    refs.callMonitorTimerRef.current = setInterval(async () => {
      pollCount++;
      if (pollCount > 20) {
        if (refs.callMonitorTimerRef.current) {
          clearInterval(refs.callMonitorTimerRef.current);
          refs.callMonitorTimerRef.current = null;
        }
        return;
      }
      syncMessagesRef.current(targetSid);
    }, 3500);
  };

  const processQueue = async () => {
    if (refs.isDispatchingRef.current || refs.pendingQueueRef.current.length === 0) return;
    if (refs.burstDebounceTimerRef.current) {
      clearTimeout(refs.burstDebounceTimerRef.current);
      refs.burstDebounceTimerRef.current = null;
    }
    refs.isDispatchingRef.current = true;

    const burstItems = refs.pendingQueueRef.current.splice(0, refs.pendingQueueRef.current.length);
    const textToProcess = burstItems.map((b) => b.text).filter(Boolean).join('\n');
    const attachmentsToSend: WidgetAttachment[] = burstItems.flatMap((b) => b.attachments || []);

    const preTypingMs = typingWaitMs(refs);
    if (refs.preTypingTimerRef.current) clearTimeout(refs.preTypingTimerRef.current);
    if (preTypingMs > 0) {
      refs.preTypingTimerRef.current = setTimeout(() => setIsAgentTyping(true), preTypingMs);
    } else {
      setIsAgentTyping(true);
    }

    const requestStartedAt = Date.now();
    const controller = new AbortController();
    refs.activeFetchAbortRef.current = controller;
    let didTimeout = false;
    const requestTimeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, 45000);

    try {
      const res = await fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: textToProcess,
          messages: burstItems.map((b) => ({ id: b.id, text: b.text, attachments: b.attachments })),
          attachments: attachmentsToSend,
          sessionId,
          platform: 'web',
          chatType: 'Live',
          visitor: getVisitorContext(),
          proactiveMessages: messages
            .filter((m) => m.role === 'agent')
            .map((m) => ({ role: 'agent', content: m.text })),
        }),
      });

      const data = await res.json();
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      if (typeof data.agentEnabled === 'boolean') setAgentEnabled(data.agentEnabled);

      if (data.humanTakeover) {
        if (refs.preTypingTimerRef.current) clearTimeout(refs.preTypingTimerRef.current);
        setIsAgentTyping(false);
        if (data.reply) {
          setMessages((prev) => [
            ...prev,
            { id: `reply_${Date.now()}`, role: 'admin', text: data.reply, timestamp: formatShortTimeNow() },
          ]);
        }
        return;
      }

      const isDelayEnabled = Boolean(data?.delayConfig?.delayEnabled);
      const initialPauseSec = isDelayEnabled
        ? typeof data?.delayConfig?.delaySeconds === 'number'
          ? Number(data.delayConfig.delaySeconds)
          : refs.runtimeDelayConfigRef.current?.sequenceConfig?.interactedDelaySeconds ?? 20
        : 0;
      const typingSpeedCps = isDelayEnabled ? Number(data.delayConfig.typingSpeedCps) || 30 : 1000;
      const bubblePauseSec = isDelayEnabled ? Number(data.delayConfig.bubbleDelaySeconds) || 1.5 : 0.2;

      const allReplies: string[] =
        Array.isArray(data.replies) && data.replies.length > 0
          ? data.replies
          : data.reply
            ? [data.reply]
            : [];
      const serverDeliverIsoList: string[] = Array.isArray(data.replyDeliverAtIso)
        ? data.replyDeliverAtIso
        : [];
      const serverNowOffsetMs =
        typeof data.serverNowMs === 'number' ? data.serverNowMs - Date.now() : 0;

      if (allReplies.length > 0) {
        if (refs.preTypingTimerRef.current) clearTimeout(refs.preTypingTimerRef.current);
        if (refs.pendingFutureSyncTimerRef.current) {
          clearTimeout(refs.pendingFutureSyncTimerRef.current);
          refs.pendingFutureSyncTimerRef.current = null;
        }
        refs.hasPendingSyncTypingRef.current = false;
        // A quick answer must not make the typing indicator pop up early.
        await new Promise((resolve) => setTimeout(resolve, typingWaitMs(refs)));
        setIsAgentTyping(true);

        for (let i = 0; i < allReplies.length; i++) {
          const bubbleText = allReplies[i];
          const waitMs = computeReplyWaitMs({
            isDelayEnabled,
            bubbleIndex: i,
            bubbleText,
            serverDeliverIso: serverDeliverIsoList[i],
            serverNowOffsetMs,
            initialPauseSec,
            typingSpeedCps,
            bubblePauseSec,
            requestStartedAt,
          });

          const wasCancelled = await waitWithTakeoverCheck(waitMs, bubbleText);
          if (wasCancelled) {
            setIsAgentTyping(false);
            break;
          }

          const agentMsg: Message = {
            id: `reply_${Date.now()}_${i}`,
            role: 'agent',
            text: bubbleText,
            timestamp: formatShortTimeNow(),
          };
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'agent' && last.text.trim() === bubbleText.trim()) return prev;
            return [...prev, agentMsg];
          });
          notifyIncomingAgentMessage(bubbleText);
          markSeenByVisitor();
        }
      }

      const isScheduleConfirmation = allReplies.some(isScheduleConfirmationText);
      const agentSaidTakeTime = allReplies.some((r) => TAKE_TIME_RE.test(r));

      if (isScheduleConfirmation || data.conversationStage === 'CALL_SCHEDULED' || data.callTriggered) {
        refs.hasScheduledCallRef.current = true;
        refs.isConversationCompletedRef.current = true;
        resetInactivityTimer();
      } else if (agentSaidTakeTime) {
        isWaitingForUserRef.current = true;
        resetInactivityTimer();
      } else {
        refs.hasSentInactivityPromptRef.current = false;
        startInactivityTimer();
      }

      if (data.callTriggered) {
        console.log('📞 [Live Chat] Live outbound call triggered successfully. Monitoring call outcome...');
        startOutboundCallMonitor(data.sessionId || sessionId, data.dialedPhone || '');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' && !didTimeout) return;
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'agent',
          text: 'I experienced a brief connection delay. Could you please send that again?',
          timestamp: formatShortTimeNow(),
        },
      ]);
    } finally {
      clearTimeout(requestTimeoutId);
      if (refs.activeFetchAbortRef.current === controller) refs.activeFetchAbortRef.current = null;
      if (refs.preTypingTimerRef.current) {
        clearTimeout(refs.preTypingTimerRef.current);
        refs.preTypingTimerRef.current = null;
      }
      setIsAgentTyping(false);
      refs.isDispatchingRef.current = false;
      setIsLoading(false);
      setTimeout(() => inputRef.current?.focus(), 30);

      if (refs.pendingQueueRef.current.length > 0) waitForMore();
    }
  };
  processQueueRef.current = processQueue;

  // Still typing the rest of the question: keep waiting (up to the cap).
  useEffect(() => {
    if (!inputValue.trim() || refs.isDispatchingRef.current || refs.pendingQueueRef.current.length === 0) return;
    scheduleBurst(refs, burstRef.current, () => processQueueRef.current());
  }, [inputValue, refs]);

  // Watchdog & timer cleanup on unmount
  useEffect(() => {
    const queueWatchdog = setInterval(() => {
      if (
        refs.pendingQueueRef.current.length > 0 &&
        !refs.isDispatchingRef.current &&
        !refs.burstDebounceTimerRef.current
      ) {
        processQueueRef.current();
      }
    }, 1500);

    return () => {
      clearInterval(queueWatchdog);
      if (refs.burstDebounceTimerRef.current) {
        clearTimeout(refs.burstDebounceTimerRef.current);
        refs.burstDebounceTimerRef.current = null;
      }
      if (refs.callMonitorTimerRef.current) {
        clearInterval(refs.callMonitorTimerRef.current);
        refs.callMonitorTimerRef.current = null;
      }
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
    };
  }, [refs, inactivityTimerRef]);

  const handleSendMessage = (textToSend?: string) => {
    const rawText = (textToSend || inputValue).trim();
    const attachmentsForTurn = textToSend ? [] : [...pendingAttachments];
    if (!rawText && attachmentsForTurn.length === 0) return;

    const displayPlaceholder =
      !rawText && attachmentsForTurn.length > 0
        ? attachmentsForTurn[0].type === 'image'
          ? '[Sent an image]'
          : `[Sent an attachment: ${attachmentsForTurn[0].name || 'file'}]`
        : rawText;

    setTimeout(() => inputRef.current?.focus(), 20);
    refs.lastUserMessageSentAtRef.current = Date.now();
    refs.hasUserRepliedRef.current = true;
    clearAllSequenceTimers();
    resetInactivityTimer();
    refs.hasSentInactivityPromptRef.current = false;

    if (WAIT_INTENT_RE.test(displayPlaceholder)) {
      isWaitingForUserRef.current = true;
      resetInactivityTimer();
    } else {
      isWaitingForUserRef.current = false;
    }

    const userMsg: Message = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: displayPlaceholder,
      ...(attachmentsForTurn.length > 0 ? { attachments: attachmentsForTurn } : {}),
      timestamp: formatShortTimeNow(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    emitVisitorTyping('', true);
    if (!textToSend && attachmentsForTurn.length > 0) setPendingAttachments([]);

    const targetSid = sessionId || safeStorage.getItem('mph_chat_session_id') || '';
    if (targetSid && apiEndpoint.includes('/api/new-live-chat')) {
      try {
        fetch(apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            type: 'persist_user_message',
            sessionId: targetSid,
            mid: userMsg.id,
            message: displayPlaceholder,
            attachments: attachmentsForTurn,
            visitor: getVisitorContext(),
          }),
        }).catch(() => {});
      } catch {
        // Ignore persist error
      }
    }

    refs.pendingQueueRef.current.push({
      id: userMsg.id,
      text: displayPlaceholder,
      ...(attachmentsForTurn.length > 0 ? { attachments: attachmentsForTurn } : {}),
    });

    if (refs.isDispatchingRef.current) return;

    // Quick-reply buttons are complete answers; typed messages may still be continuing.
    waitForMore(textToSend ? QUICK_REPLY_WAIT_MS : undefined);
  };

  return { handleSendMessage };
}
