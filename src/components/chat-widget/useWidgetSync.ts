'use client';

import { useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  formatSequenceMessageText,
  normalizeLiveChatSequenceConfig,
} from '@/lib/liveChatSequenceConfig';
import {
  LIVE_CHAT_ADVISOR,
  LiveChatAdvisorPersona,
  resolveLiveChatAdvisorName,
} from '@/lib/liveChatAdvisorConfig';
import {
  createSessionId,
  dedupeConsecutiveMessages,
  formatShortTimeNow,
  getVisitorContext,
  isScheduleConfirmationText,
  isVisibleWidgetMessage,
  safeStorage,
} from './widgetBrowserHelpers';
import { typingWaitMs } from './burstTimer';
import type { ActiveCallBannerState, Message, QueuedOutboundItem, RuntimeDelayConfig } from './types';

export interface WidgetSyncSharedRefs {
  activeTimersRef: React.MutableRefObject<NodeJS.Timeout[]>;
  callMonitorTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  preTypingTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  pendingFutureSyncTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  hasPendingSyncTypingRef: React.MutableRefObject<boolean>;
  hasSentInactivityPromptRef: React.MutableRefObject<boolean>;
  isConversationCompletedRef: React.MutableRefObject<boolean>;
  hasScheduledCallRef: React.MutableRefObject<boolean>;
  pendingQueueRef: React.MutableRefObject<QueuedOutboundItem[]>;
  isDispatchingRef: React.MutableRefObject<boolean>;
  burstDebounceTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  activeFetchAbortRef: React.MutableRefObject<AbortController | null>;
  lastUserMessageSentAtRef: React.MutableRefObject<number>;
  hasUserRepliedRef: React.MutableRefObject<boolean>;
  messagesRef: React.MutableRefObject<Message[]>;
  runtimeDelayConfigRef: React.MutableRefObject<RuntimeDelayConfig>;
}

export function useWidgetSync({
  apiEndpoint,
  customSessionId,
  inline,
  isOpen,
  proactive,
  sessionId,
  setSessionId,
  messages,
  setMessages,
  isLoading,
  setIsLoading,
  isAgentTyping,
  setIsAgentTyping,
  setAgentEnabled,
  advisorName,
  setAdvisorName,
  setAdvisorPersona,
  setHasAdvisorJoined,
  setRuntimeDelayConfig,
  setActiveCallBanner,
  refs,
  clearAllSequenceTimers,
  addSequenceTimer,
  resetInactivityTimer,
  startPreChatNudgeSequence,
  notifyIncomingAgentMessage,
  handleServerRemoteOpenCommandRef,
}: {
  apiEndpoint: string;
  customSessionId?: string;
  inline: boolean;
  isOpen: boolean;
  proactive: boolean;
  sessionId: string;
  setSessionId: React.Dispatch<React.SetStateAction<string>>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  isLoading: boolean;
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>;
  isAgentTyping: boolean;
  setIsAgentTyping: React.Dispatch<React.SetStateAction<boolean>>;
  setAgentEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  advisorName: string;
  setAdvisorName: React.Dispatch<React.SetStateAction<string>>;
  setAdvisorPersona: React.Dispatch<React.SetStateAction<LiveChatAdvisorPersona>>;
  setHasAdvisorJoined: React.Dispatch<React.SetStateAction<boolean>>;
  setRuntimeDelayConfig: React.Dispatch<React.SetStateAction<RuntimeDelayConfig>>;
  setActiveCallBanner: React.Dispatch<React.SetStateAction<ActiveCallBannerState | null>>;
  refs: WidgetSyncSharedRefs;
  clearAllSequenceTimers: () => void;
  addSequenceTimer: (fn: () => void, delayMs: number) => NodeJS.Timeout;
  resetInactivityTimer: () => void;
  startPreChatNudgeSequence: () => void;
  notifyIncomingAgentMessage: (msgText?: string) => void;
  handleServerRemoteOpenCommandRef: React.MutableRefObject<(cmdId: string) => void>;
}) {
  const isFetchingRef = useRef<boolean>(false);

  const syncMessagesFromServer = useCallback(
    async (sid: string, isInitialMount = false) => {
      if (!sid || isFetchingRef.current) return;
      if (
        refs.isDispatchingRef.current ||
        refs.pendingQueueRef.current.length > 0 ||
        Date.now() - refs.lastUserMessageSentAtRef.current < 8000
      ) {
        return;
      }
      try {
        isFetchingRef.current = true;
        const syncParams = new URLSearchParams({ sessionId: sid });
        if (isInitialMount && typeof window !== 'undefined') {
          const ctx = getVisitorContext();
          const urlSearch = new URLSearchParams(window.location.search);
          const isEmbeddedTrack = urlSearch.get('trackVisitor') === '1' || inline;
          const isCrmAdminPage =
            (window.location.pathname.startsWith('/new-live-chat') ||
              window.location.pathname.startsWith('/live-stats')) &&
            !urlSearch.get('embed');
          if (isEmbeddedTrack && !isCrmAdminPage) {
            syncParams.set('trackVisitor', '1');
            if (ctx.pageUrl) syncParams.set('pageUrl', ctx.pageUrl);
            if (ctx.pageTitle) syncParams.set('pageTitle', ctx.pageTitle);
            if (ctx.referrer) syncParams.set('ref', ctx.referrer);
            if (ctx.timeZone) syncParams.set('tz', ctx.timeZone);
            if (ctx.brand) syncParams.set('brand', ctx.brand);
          }
        }

        const res = await fetch(`${apiEndpoint}?${syncParams.toString()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();

        const resolvedName = resolveLiveChatAdvisorName(data.advisorName);
        setAdvisorPersona(LIVE_CHAT_ADVISOR.persona);
        setAdvisorName(resolvedName);
        if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
          try {
            window.parent.postMessage(
              {
                type: 'MPH_CONFIG_LOADED',
                advisorPersona: LIVE_CHAT_ADVISOR.persona,
                advisorName: resolvedName,
              },
              '*'
            );
          } catch {
            // Ignore postMessage failure
          }
        }

        if (data.remoteOpenCommandId) {
          handleServerRemoteOpenCommandRef.current(data.remoteOpenCommandId);
        }

        if (data.delayConfig) {
          const nextSequence = normalizeLiveChatSequenceConfig(
            data.delayConfig.sequenceConfig,
            data.delayConfig.delaySeconds
          );
          setRuntimeDelayConfig({
            delayEnabled: data.delayConfig.delayEnabled !== false,
            delaySeconds:
              typeof data.delayConfig.delaySeconds === 'number'
                ? data.delayConfig.delaySeconds
                : nextSequence.interactedDelaySeconds,
            typingSpeedCps:
              typeof data.delayConfig.typingSpeedCps === 'number'
                ? data.delayConfig.typingSpeedCps
                : 30,
            bubbleDelaySeconds:
              typeof data.delayConfig.bubbleDelaySeconds === 'number'
                ? data.delayConfig.bubbleDelaySeconds
                : 1.5,
            preTypingDelaySeconds:
              typeof data.delayConfig.preTypingDelaySeconds === 'number'
                ? data.delayConfig.preTypingDelaySeconds
                : 1.5,
            inactivitySeconds:
              typeof data.delayConfig.inactivitySeconds === 'number'
                ? data.delayConfig.inactivitySeconds
                : nextSequence.postInteractionInactivitySeconds,
            sequenceConfig: nextSequence,
          });
        }

        if (
          data.conversationStage === 'CALL_SCHEDULED' ||
          data.callTriggered ||
          data.chatOutcome === 'Call Triggered' ||
          data.chatOutcome === 'Call Scheduled'
        ) {
          refs.isConversationCompletedRef.current = true;
          refs.hasScheduledCallRef.current = true;
          resetInactivityTimer();
        }

        if (!data.success || !Array.isArray(data.messages) || data.messages.length === 0) return;

        const serverHasUser = data.messages.some((m: any) => m.role === 'user');
        const serverHasOldIntro = data.messages.some(
          (m: any) =>
            (m.text || m.content || '').includes('looking into publishing options') ||
            (m.text || m.content || '').includes('Working on a manuscript')
        );
        if (!serverHasUser && serverHasOldIntro) return;

        const serverNowMs = typeof data.serverNowMs === 'number' ? data.serverNowMs : Date.now();
        const pendingDeliverTimes = ((data.messages || []) as any[])
          .filter((m) => m?.role === 'agent' && m?.deliverAt)
          .map((m) => new Date(m.deliverAt).getTime())
          .filter((ms) => !Number.isNaN(ms) && ms > serverNowMs);

        if (refs.pendingFutureSyncTimerRef.current) {
          clearTimeout(refs.pendingFutureSyncTimerRef.current);
          refs.pendingFutureSyncTimerRef.current = null;
        }
        if (pendingDeliverTimes.length > 0) {
          const nextDeliverWaitMs = Math.max(
            Math.min(...pendingDeliverTimes) - serverNowMs + 250,
            400
          );
          refs.hasPendingSyncTypingRef.current = true;
          setTimeout(() => {
            if (refs.hasPendingSyncTypingRef.current) setIsAgentTyping(true);
          }, typingWaitMs(refs));
          refs.pendingFutureSyncTimerRef.current = setTimeout(() => {
            syncMessagesFromServer(sid, false);
          }, nextDeliverWaitMs);
        } else if (refs.hasPendingSyncTypingRef.current) {
          refs.hasPendingSyncTypingRef.current = false;
          if (!refs.isDispatchingRef.current && refs.pendingQueueRef.current.length === 0) {
            setIsAgentTyping(false);
          }
        }

        const rawServerMsgs = ((data.messages || []) as Message[]).filter((m: any) => {
          if (!isVisibleWidgetMessage(m)) return false;
          if (m.role === 'agent' && m.deliverAt) {
            const dMs = new Date(m.deliverAt).getTime();
            if (!Number.isNaN(dMs) && dMs > serverNowMs) return false;
          }
          return true;
        });
        const dedupedServerMsgs = dedupeConsecutiveMessages(rawServerMsgs);

        if (dedupedServerMsgs.some((m) => m.role === 'agent' && isScheduleConfirmationText(m.text))) {
          refs.isConversationCompletedRef.current = true;
          refs.hasScheduledCallRef.current = true;
          resetInactivityTimer();
        }

        setHasAdvisorJoined(true);

        setMessages((prev) => {
          if (
            refs.isDispatchingRef.current ||
            refs.pendingQueueRef.current.length > 0 ||
            Date.now() - refs.lastUserMessageSentAtRef.current < 8000
          ) {
            return prev;
          }

          let mergedMsgs: Message[] = dedupedServerMsgs.map((sm) => ({ ...sm }));
          const clientIntro = prev.find(
            (m) => m.id?.startsWith('intro_') || (Array.isArray(m.options) && m.options.length > 0)
          );

          if (!serverHasUser && clientIntro) {
            const matchIdx = mergedMsgs.findIndex(
              (sm) => sm.role === 'agent' && sm.text.trim() === clientIntro.text.trim()
            );
            if (matchIdx === -1) {
              const firstServerTime = mergedMsgs[0]?.timestamp;
              mergedMsgs = [
                firstServerTime ? { ...clientIntro, timestamp: firstServerTime } : clientIntro,
                ...mergedMsgs,
              ];
            } else if (!mergedMsgs[matchIdx].options?.length) {
              mergedMsgs[matchIdx] = { ...mergedMsgs[matchIdx], options: clientIntro.options };
            }
          }

          const hasChanged =
            mergedMsgs.length !== prev.length ||
            mergedMsgs.some(
              (sm, idx) =>
                !prev[idx] ||
                prev[idx].text !== sm.text ||
                prev[idx].role !== sm.role ||
                (prev[idx].attachments?.length || 0) !== (sm.attachments?.length || 0) ||
                Boolean(prev[idx].options?.length) !== Boolean(sm.options?.length)
            );

          if (!hasChanged) return prev;

          if (mergedMsgs.length > prev.length && refs.callMonitorTimerRef.current) {
            clearInterval(refs.callMonitorTimerRef.current);
            refs.callMonitorTimerRef.current = null;
          }
          if (prev.length > 0 && mergedMsgs.length > prev.length) {
            const newestMsg = mergedMsgs[mergedMsgs.length - 1];
            if (newestMsg && (newestMsg.role === 'agent' || newestMsg.role === 'admin')) {
              setTimeout(() => notifyIncomingAgentMessage(newestMsg.text), 50);
            }
          }
          return mergedMsgs;
        });

        if (typeof data.agentEnabled === 'boolean') setAgentEnabled(data.agentEnabled);
        if (serverHasUser && !refs.hasUserRepliedRef.current) {
          refs.hasUserRepliedRef.current = true;
          clearAllSequenceTimers();
        }
      } catch {
        // Quiet on network drop
      } finally {
        isFetchingRef.current = false;
      }
    },
    [
      apiEndpoint,
      inline,
      clearAllSequenceTimers,
      notifyIncomingAgentMessage,
      resetInactivityTimer,
      handleServerRemoteOpenCommandRef,
      refs,
      setAdvisorName,
      setAdvisorPersona,
      setAgentEnabled,
      setHasAdvisorJoined,
      setIsAgentTyping,
      setMessages,
      setRuntimeDelayConfig,
    ]
  );

  // Initialize or restore session on mount
  useEffect(() => {
    let urlSessionId = '';
    try {
      if (typeof window !== 'undefined' && window.location.search) {
        urlSessionId = new URLSearchParams(window.location.search).get('sessionId') || '';
      }
    } catch {
      // Ignore invalid URL query
    }

    let currentId = customSessionId || urlSessionId || safeStorage.getItem('mph_chat_session_id');
    if (!currentId) {
      currentId = createSessionId();
      safeStorage.setItem('mph_chat_session_id', currentId);
    }
    setSessionId(currentId);

    const saved = safeStorage.getItem(`mph_chat_msgs_${currentId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.some((m: Message) => m.role === 'user')) {
          setMessages(parsed);
          refs.hasUserRepliedRef.current = true;
        } else {
          safeStorage.removeItem(`mph_chat_msgs_${currentId}`);
          setMessages([]);
          refs.hasUserRepliedRef.current = false;
        }
      } catch {
        setMessages([]);
        refs.hasUserRepliedRef.current = false;
      }
    } else {
      setMessages([]);
      refs.hasUserRepliedRef.current = false;
    }

    syncMessagesFromServer(currentId, true);
  }, [customSessionId, syncMessagesFromServer, refs, setMessages, setSessionId]);

  const runIntroSequence = useCallback(
    (targetSid: string) => {
      if (refs.hasUserRepliedRef.current) return;
      if (refs.messagesRef.current.some((m) => m.id?.startsWith('intro_'))) return;
      clearAllSequenceTimers();
      setHasAdvisorJoined(true);

      const seq = refs.runtimeDelayConfigRef.current?.sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG;
      const firstMsgCfg = seq.firstMessage || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.firstMessage;

      const deliverFirstBubble = () => {
        if (refs.hasUserRepliedRef.current) return;
        if (refs.messagesRef.current.some((m) => m.id?.startsWith('intro_'))) return;
        setIsAgentTyping(false);

        const formattedText = formatSequenceMessageText(firstMsgCfg.text, advisorName || 'Alex');
        const singleIntroBubble: Message = {
          id: `intro_${Date.now()}_1`,
          role: 'agent',
          text: formattedText,
          timestamp: formatShortTimeNow(),
          ...(firstMsgCfg.options?.length ? { options: firstMsgCfg.options } : {}),
        };

        setMessages([singleIntroBubble]);
        const resolvedSid = targetSid || sessionId || safeStorage.getItem('mph_chat_session_id') || '';
        if (resolvedSid) {
          safeStorage.setItem(`mph_chat_msgs_${resolvedSid}`, JSON.stringify([singleIntroBubble]));
          try {
            fetch(apiEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'record_initial_greeting',
                sessionId: resolvedSid,
                visitor: getVisitorContext(),
                greeting: { ...singleIntroBubble, timestamp: new Date().toISOString() },
              }),
              keepalive: true,
            }).catch(() => {});
          } catch {
            // Ignore greeting record failure
          }
        }

        notifyIncomingAgentMessage(singleIntroBubble.text);
        refs.hasSentInactivityPromptRef.current = false;
        startPreChatNudgeSequence();
      };

      if (!firstMsgCfg.enabled) {
        refs.hasSentInactivityPromptRef.current = false;
        startPreChatNudgeSequence();
        return;
      }

      const firstDelayMs = Math.max(Number(firstMsgCfg.delaySeconds) || 0, 0) * 1000;
      if (firstDelayMs <= 0) {
        deliverFirstBubble();
        return;
      }

      addSequenceTimer(() => {
        if (!refs.hasUserRepliedRef.current) setIsAgentTyping(true);
      }, Math.min(200, Math.floor(firstDelayMs / 2)));

      addSequenceTimer(deliverFirstBubble, firstDelayMs);
    },
    [
      addSequenceTimer,
      advisorName,
      apiEndpoint,
      clearAllSequenceTimers,
      notifyIncomingAgentMessage,
      refs,
      sessionId,
      setHasAdvisorJoined,
      setIsAgentTyping,
      setMessages,
      startPreChatNudgeSequence,
    ]
  );

  // Trigger proactive intro once sessionId is initialized
  useEffect(() => {
    if (!proactive || (!isOpen && !inline) || refs.hasUserRepliedRef.current || messages.length > 0 || !sessionId) {
      return;
    }
    runIntroSequence(sessionId);
    return () => clearAllSequenceTimers();
  }, [proactive, isOpen, inline, sessionId, messages.length, runIntroSequence, clearAllSequenceTimers, refs]);

  // Periodic polling for two-way live sync (admin replies from CRM)
  useEffect(() => {
    if (!sessionId || (!isOpen && !inline) || messages.length === 0) return;

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (
        isLoading ||
        refs.isDispatchingRef.current ||
        isAgentTyping ||
        refs.pendingQueueRef.current.length > 0 ||
        Date.now() - refs.lastUserMessageSentAtRef.current < 8000
      ) {
        return;
      }
      syncMessagesFromServer(sessionId);
    }, 2500);

    const onVisibility = () => {
      if (!document.hidden && (isOpen || inline) && messages.length > 0) {
        syncMessagesFromServer(sessionId);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sessionId, isOpen, inline, messages.length, isLoading, isAgentTyping, syncMessagesFromServer, refs]);

  // Save messages to safe storage
  useEffect(() => {
    if (sessionId && messages.length > 0) {
      safeStorage.setItem(`mph_chat_msgs_${sessionId}`, JSON.stringify(messages));
    }
  }, [messages, sessionId]);

  const handleClearChat = useCallback(async () => {
    try {
      const currentSid = sessionId || safeStorage.getItem('mph_chat_session_id') || '';
      clearAllSequenceTimers();
      if (refs.burstDebounceTimerRef.current) {
        clearTimeout(refs.burstDebounceTimerRef.current);
        refs.burstDebounceTimerRef.current = null;
      }
      refs.pendingQueueRef.current = [];
      refs.activeFetchAbortRef.current?.abort();
      refs.activeFetchAbortRef.current = null;
      refs.isDispatchingRef.current = false;
      resetInactivityTimer();
      refs.hasSentInactivityPromptRef.current = false;
      setActiveCallBanner(null);
      setIsLoading(false);
      setIsAgentTyping(false);
      setHasAdvisorJoined(false);
      refs.hasUserRepliedRef.current = false;
      setMessages([]);

      if (currentSid) {
        await fetch(`${apiEndpoint}?sessionId=${encodeURIComponent(currentSid)}`, {
          method: 'DELETE',
        }).catch((e) => console.warn('Failed to delete chat log on server:', e));
        safeStorage.removeItem(`mph_chat_msgs_${currentSid}`);
      }
      safeStorage.removeItem('mph_chat_session_id');

      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('mph_visitor_sid');
          localStorage.removeItem(`mph_chat_msgs_${currentSid}`);
        } catch {
          // Ignore storage error
        }
        if (window.parent && window.parent !== window) {
          try {
            window.parent.postMessage({ type: 'MPH_CLEAR_SESSION' }, '*');
          } catch {
            // Ignore postMessage error
          }
        }
      }

      const freshId = createSessionId();
      setSessionId(freshId);
      safeStorage.setItem('mph_chat_session_id', freshId);
      toast.success('Chat history cleared! (Client & DB)', { icon: '🧹', duration: 2500 });

      if (proactive) {
        refs.messagesRef.current = [];
        runIntroSequence(freshId);
      }
    } catch (err) {
      console.error('Error clearing chat:', err);
      toast.error('Failed to clear chat');
    }
  }, [
    apiEndpoint,
    clearAllSequenceTimers,
    proactive,
    refs,
    resetInactivityTimer,
    runIntroSequence,
    sessionId,
    setActiveCallBanner,
    setHasAdvisorJoined,
    setIsAgentTyping,
    setIsLoading,
    setMessages,
    setSessionId,
  ]);

  return { syncMessagesFromServer, runIntroSequence, handleClearChat };
}
