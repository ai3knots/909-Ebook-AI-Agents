'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { normalizeLiveChatSequenceConfig } from '@/lib/liveChatSequenceConfig';
import {
  LIVE_CHAT_ADVISOR,
  LiveChatAdvisorPersona,
  resolveLiveChatAdvisorName,
} from '@/lib/liveChatAdvisorConfig';
import { useWidgetRemoteBridge } from './chat-widget/useWidgetRemoteBridge';
import {
  useInactivityEscalation,
  type FollowUpDispatchParams,
  type FollowUpDispatchResult,
} from './chat-widget/useInactivityEscalation';
import { useWidgetPresence } from './chat-widget/useWidgetPresence';
import { useWidgetAttachments } from './chat-widget/useWidgetAttachments';
import { useWidgetSync, WidgetSyncSharedRefs } from './chat-widget/useWidgetSync';
import { useWidgetDispatcher } from './chat-widget/useWidgetDispatcher';
import { postIdleMessage } from './chat-widget/postIdleMessage';
import { WidgetFloatingLauncher, WidgetHeader } from './chat-widget/WidgetHeader';
import { WidgetMessageFeed } from './chat-widget/WidgetMessageFeed';
import { WidgetComposer } from './chat-widget/WidgetComposer';
import { MPS_BRAND } from '@/lib/brands/mps';
import { AdvisorAvatarContext } from './chat-widget/advisorAvatarContext';
import { widgetThemeCssVars } from '@/lib/brands/widgetTheme';
import {
  detectClearChatVisibility,
  formatShortTimeNow,
  getVisitorContext,
  safeStorage,
} from './chat-widget/widgetBrowserHelpers';
import type {
  ActiveCallBannerState,
  ChatWidgetProps,
  Message,
  QueuedOutboundItem,
  RuntimeDelayConfig,
} from './chat-widget/types';

export type { WidgetAttachment, Message } from './chat-widget/types';

export default function ChatWidget({
  initialOpen = false,
  inline = false,
  customSessionId,
  apiEndpoint = '/api/new-live-chat',
  proactive = false,
  initialAdvisorPersona = LIVE_CHAT_ADVISOR.persona,
  initialAdvisorName = LIVE_CHAT_ADVISOR.name,
  companyName = LIVE_CHAT_ADVISOR.companyName,
  initialRuntimeConfig,
  showClearChat,
  showTimestamps = false,
  theme = MPS_BRAND.widget.theme,
  advisorAvatarSrc = LIVE_CHAT_ADVISOR.widgetAvatarSrc,
}: ChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(initialOpen || inline);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAgentTyping, setIsAgentTyping] = useState(false);
  const [sessionId, setSessionId] = useState<string>('');
  const [agentEnabled, setAgentEnabled] = useState(true);
  const [advisorPersona, setAdvisorPersona] = useState<LiveChatAdvisorPersona>(initialAdvisorPersona);
  const [advisorName, setAdvisorName] = useState(() => resolveLiveChatAdvisorName(initialAdvisorName));
  const [hasAdvisorJoined, setHasAdvisorJoined] = useState(false);
  const [isClearChatVisible, setIsClearChatVisible] = useState(false);
  const [activeCallBanner, setActiveCallBanner] = useState<ActiveCallBannerState | null>(null);

  const initialNormalizedSequence = normalizeLiveChatSequenceConfig(
    initialRuntimeConfig?.sequenceConfig,
    initialRuntimeConfig?.delaySeconds
  );
  const [runtimeDelayConfig, setRuntimeDelayConfig] = useState<RuntimeDelayConfig>({
    delayEnabled: initialRuntimeConfig?.delayEnabled !== false,
    delaySeconds:
      typeof initialRuntimeConfig?.delaySeconds === 'number'
        ? initialRuntimeConfig.delaySeconds
        : initialNormalizedSequence.interactedDelaySeconds,
    typingSpeedCps: initialRuntimeConfig?.typingSpeedCps ?? 30,
    bubbleDelaySeconds: initialRuntimeConfig?.bubbleDelaySeconds ?? 1.5,
    preTypingDelaySeconds: initialRuntimeConfig?.preTypingDelaySeconds ?? 1.5,
    inactivitySeconds:
      initialRuntimeConfig?.inactivitySeconds ??
      initialNormalizedSequence.postInteractionInactivitySeconds,
    sequenceConfig: initialNormalizedSequence,
  });

  useEffect(() => {
    setIsClearChatVisible(detectClearChatVisibility(showClearChat));
  }, [showClearChat]);

  useEffect(() => {
    if (initialAdvisorPersona) setAdvisorPersona(initialAdvisorPersona);
    if (initialAdvisorName) setAdvisorName(initialAdvisorName);
  }, [initialAdvisorPersona, initialAdvisorName]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const activeTimersRef = useRef<NodeJS.Timeout[]>([]);
  const callMonitorTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const preTypingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingFutureSyncTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasPendingSyncTypingRef = useRef<boolean>(false);
  const hasSentInactivityPromptRef = useRef<boolean>(false);
  const isConversationCompletedRef = useRef<boolean>(false);
  const hasScheduledCallRef = useRef<boolean>(false);
  const isWaitingForUserRef = useRef<boolean>(false);
  const pendingQueueRef = useRef<QueuedOutboundItem[]>([]);
  const isDispatchingRef = useRef<boolean>(false);
  const burstDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const lastUserMessageSentAtRef = useRef<number>(0);
  const hasUserRepliedRef = useRef<boolean>(false);
  const runtimeDelayConfigRef = useRef(runtimeDelayConfig);
  runtimeDelayConfigRef.current = runtimeDelayConfig;
  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;
  const syncMessagesRef = useRef<(sid: string) => void>(() => {});
  const handleServerRemoteOpenCommandRef = useRef<(cmdId: string) => void>(() => {});

  const sharedRefs = useMemo<WidgetSyncSharedRefs>(
    () => ({
      activeTimersRef,
      callMonitorTimerRef,
      preTypingTimerRef,
      pendingFutureSyncTimerRef,
      hasPendingSyncTypingRef,
      hasSentInactivityPromptRef,
      isConversationCompletedRef,
      hasScheduledCallRef,
      pendingQueueRef,
      isDispatchingRef,
      burstDebounceTimerRef,
      activeFetchAbortRef,
      lastUserMessageSentAtRef,
      hasUserRepliedRef,
      messagesRef,
      runtimeDelayConfigRef,
    }),
    []
  );

  const {
    emitVisitorTyping,
    markSeenByVisitor,
    notifyIncomingAgentMessage,
    handleHostOpenState,
    playMessageChime,
  } = useWidgetPresence({
    apiEndpoint,
    sessionId,
    isOpen,
    inline,
    setIsOpen,
    advisorPersona,
    advisorName,
    messagesLength: messages.length,
  });

  const dispatchIdleAgentMessage = useCallback(
    async ({ text, list, index, step, options }: FollowUpDispatchParams): Promise<FollowUpDispatchResult> => {
      if (isConversationCompletedRef.current || hasScheduledCallRef.current || isWaitingForUserRef.current) {
        return 'blocked';
      }

      const currentSid = sessionId || safeStorage.getItem('mph_chat_session_id') || '';
      const sentAt = lastUserMessageSentAtRef.current;
      if (currentSid) {
        const introBubbles = (messagesRef.current || [])
          .filter((m) => m.role === 'agent' && m.text.trim() !== text.trim())
          .map((m) => ({ role: 'agent', content: m.text }));
        const result = await postIdleMessage(apiEndpoint, {
          message: text,
          followUp: { list, index, stepId: step.id, kind: step.kind },
          options,
          sessionId: currentSid,
          visitor: getVisitorContext(),
          proactiveMessages: introBubbles,
        });
        if (result !== 'sent') return result;
        // If the visitor wrote while we were saving, the server sync places the nudge in order.
        if (lastUserMessageSentAtRef.current !== sentAt) return 'sent';
      }

      const msgObj: Message = {
        id: `inact_${list}_${step.id}_${Date.now()}`,
        role: 'agent',
        text,
        ...(Array.isArray(options) && options.length > 0 ? { options } : {}),
        timestamp: formatShortTimeNow(),
      };

      setMessages((prev) => {
        let lastUserIdx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i].role === 'user') {
            lastUserIdx = i;
            break;
          }
        }
        const alreadySentThisTurn = prev
          .slice(lastUserIdx + 1)
          .some((m) => m.role === 'agent' && m.text.trim() === text.trim());
        if (alreadySentThisTurn) return prev;
        const updated = [...prev, msgObj];
        if (currentSid) safeStorage.setItem(`mph_chat_msgs_${currentSid}`, JSON.stringify(updated));
        return updated;
      });

      notifyIncomingAgentMessage(text);
      return 'sent';
    },
    [apiEndpoint, sessionId, notifyIncomingAgentMessage]
  );

  const hasAnyUserReply = hasUserRepliedRef.current || messages.some((m) => m.role === 'user');
  const { startChainFromFirstMessage, resetEscalationChain } = useInactivityEscalation({
    isOpen,
    inline,
    hasUserTyping: inputValue.trim().length > 0,
    hasUserInteracted: hasAnyUserReply,
    isSuppressed: !agentEnabled,
    sequenceConfig: runtimeDelayConfig.sequenceConfig,
    advisorName,
    shouldSuppress: () =>
      isConversationCompletedRef.current ||
      hasScheduledCallRef.current ||
      isWaitingForUserRef.current,
    onTypingChange: setIsAgentTyping,
    onDispatchStep: async (params) => {
      hasSentInactivityPromptRef.current = true;
      return dispatchIdleAgentMessage(params);
    },
  });

  const { handleServerRemoteOpenCommand } = useWidgetRemoteBridge({
    sessionId,
    apiEndpoint,
    inline,
    isOpen,
    setIsOpen,
    onRemoteOpened: playMessageChime,
    onHostOpenState: handleHostOpenState,
    onVisibilityOrFocus: markSeenByVisitor,
    onIncomingOutboundMessage: () => {
      const currentSid = sessionId || safeStorage.getItem('mph_chat_session_id') || '';
      if (currentSid) syncMessagesRef.current(currentSid);
    },
  });
  handleServerRemoteOpenCommandRef.current = handleServerRemoteOpenCommand;

  const clearAllSequenceTimers = useCallback(() => {
    activeTimersRef.current.forEach(clearTimeout);
    activeTimersRef.current = [];
    if (preTypingTimerRef.current) {
      clearTimeout(preTypingTimerRef.current);
      preTypingTimerRef.current = null;
    }
    if (!isDispatchingRef.current && pendingQueueRef.current.length === 0) {
      setIsAgentTyping(false);
    }
  }, []);

  const addSequenceTimer = useCallback((fn: () => void, delayMs: number) => {
    const timer = setTimeout(fn, delayMs);
    activeTimersRef.current.push(timer);
    return timer;
  }, []);

  const { syncMessagesFromServer, handleClearChat } = useWidgetSync({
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
    refs: sharedRefs,
    clearAllSequenceTimers,
    addSequenceTimer,
    resetInactivityTimer: resetEscalationChain,
    startPreChatNudgeSequence: startChainFromFirstMessage,
    notifyIncomingAgentMessage,
    handleServerRemoteOpenCommandRef,
  });
  syncMessagesRef.current = syncMessagesFromServer;

  const {
    pendingAttachments,
    setPendingAttachments,
    isUploadingAttachment,
    fileInputRef,
    handleWidgetFileSelect,
    handleWidgetPaste,
    removeAttachment,
  } = useWidgetAttachments({
    inputRef,
    resetInactivityTimer: resetEscalationChain,
  });

  const { handleSendMessage } = useWidgetDispatcher({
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
    refs: sharedRefs,
    isWaitingForUserRef,
    inactivityTimerRef,
    clearAllSequenceTimers,
    resetInactivityTimer: resetEscalationChain,
    startInactivityTimer: startChainFromFirstMessage,
    emitVisitorTyping,
    notifyIncomingAgentMessage,
    markSeenByVisitor,
    syncMessagesRef,
  });

  // Auto-scroll, auto-focus, and auto-resize textarea
  useEffect(() => {
    if (isOpen || inline) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, isAgentTyping, isOpen, inline]);

  useEffect(() => {
    if (isOpen || inline) setTimeout(() => inputRef.current?.focus(), 50);
  }, [isOpen, inline, isLoading]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (inputValue) el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [inputValue]);

  const containerClass = inline
    ? 'w-full h-full flex flex-col bg-[var(--wt-shell)] overflow-hidden border-0 outline-none'
    : 'fixed inset-x-0 bottom-0 md:inset-x-auto md:bottom-6 md:right-6 z-50 flex flex-col w-full md:w-[520px] h-full md:h-[720px] md:max-h-[92vh] bg-[var(--wt-shell)] rounded-t-3xl md:rounded-3xl shadow-[0_25px_60px_rgba(15,23,42,0.35)] border border-slate-700/50 overflow-hidden transition-all duration-300 animate-in fade-in slide-in-from-bottom-5';

  const themeVars = useMemo(() => widgetThemeCssVars(theme), [theme]);

  return (
    // `contents` adds no box; it only carries the brand colour variables down to the widget.
    <AdvisorAvatarContext.Provider value={advisorAvatarSrc}>
    <div className="contents" style={themeVars}>
      {!inline && !isOpen && (
        <WidgetFloatingLauncher
          advisorName={advisorName}
          advisorPersona={advisorPersona}
          onOpen={() => setIsOpen(true)}
        />
      )}

      {(inline || isOpen) && (
        <div className={containerClass}>
          <WidgetHeader
            advisorName={advisorName}
            advisorPersona={advisorPersona}
            companyName={companyName}
            inline={inline}
            isClearChatVisible={isClearChatVisible}
            activeCallBanner={activeCallBanner}
            onClearChat={handleClearChat}
            onMinimize={() => setIsOpen(false)}
            onDismissCallBanner={() => setActiveCallBanner(null)}
          />

          <WidgetMessageFeed
            messages={messages}
            advisorName={advisorName}
            advisorPersona={advisorPersona}
            hasAdvisorJoined={hasAdvisorJoined}
            isAgentTyping={isAgentTyping}
            hasUserReplied={hasUserRepliedRef.current}
            isCalling={Boolean(activeCallBanner?.isCalling)}
            showTimestamps={showTimestamps}
            messagesEndRef={messagesEndRef}
            onSelectOption={(option) => {
              resetEscalationChain();
              hasSentInactivityPromptRef.current = false;
              handleSendMessage(option);
              setTimeout(() => inputRef.current?.focus(), 30);
            }}
          />

          <WidgetComposer
            companyName={companyName}
            inputValue={inputValue}
            inputRef={inputRef}
            fileInputRef={fileInputRef}
            pendingAttachments={pendingAttachments}
            isUploadingAttachment={isUploadingAttachment}
            isCalling={Boolean(activeCallBanner?.isCalling)}
            onInputChange={(val) => {
              setInputValue(val);
              resetEscalationChain();
              emitVisitorTyping(val.trim() ? val : '', !val.trim());
            }}
            onKeyDown={(e) => {
              resetEscalationChain();
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage();
              }
            }}
            onPaste={handleWidgetPaste}
            onFileSelect={handleWidgetFileSelect}
            onRemoveAttachment={removeAttachment}
            onSubmit={() => handleSendMessage()}
          />
        </div>
      )}
    </div>
    </AdvisorAvatarContext.Provider>
  );
}
