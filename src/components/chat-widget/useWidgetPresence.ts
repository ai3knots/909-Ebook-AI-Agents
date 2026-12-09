'use client';

import { useEffect, useRef, useCallback } from 'react';
import { LiveChatAdvisorPersona } from '@/lib/liveChatAdvisorConfig';
import { playMessageChime } from './widgetBrowserHelpers';

export function useWidgetPresence({
  apiEndpoint,
  sessionId,
  isOpen,
  inline,
  setIsOpen,
  advisorPersona,
  advisorName,
  messagesLength,
}: {
  apiEndpoint: string;
  sessionId: string;
  isOpen: boolean;
  inline: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  advisorPersona: LiveChatAdvisorPersona;
  advisorName: string;
  messagesLength: number;
}) {
  const lastTypingPingAtRef = useRef<number>(0);
  const trailingTypingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const hasParentConfirmedStateRef = useRef<boolean>(false);

  const emitVisitorTyping = useCallback(
    (text = '', forceStop = false) => {
      if (!sessionId) return;
      if (trailingTypingTimerRef.current) {
        clearTimeout(trailingTypingTimerRef.current);
        trailingTypingTimerRef.current = null;
      }
      const now = Date.now();
      const hasText = Boolean(text.trim());
      if (forceStop || !hasText) {
        lastTypingPingAtRef.current = 0;
        try {
          fetch(apiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'typing_ping',
              sessionId,
              isTyping: false,
              previewText: '',
            }),
            keepalive: true,
          }).catch(() => {});
        } catch {
          // Ignore typing ping error
        }
        return;
      }

      const sendPing = (latestText: string) => {
        lastTypingPingAtRef.current = Date.now();
        try {
          fetch(apiEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'typing_ping',
              sessionId,
              isTyping: true,
              previewText: latestText,
            }),
            keepalive: true,
          }).catch(() => {});
        } catch {
          // Ignore typing ping error
        }
      };

      if (now - lastTypingPingAtRef.current >= 350) {
        sendPing(text);
      } else {
        trailingTypingTimerRef.current = setTimeout(() => sendPing(text), 350);
      }
    },
    [apiEndpoint, sessionId]
  );

  const markSeenByVisitor = useCallback(() => {
    if (!sessionId) return;
    const isIframe = typeof window !== 'undefined' && window.parent !== window;
    if (isIframe) {
      if (!hasParentConfirmedStateRef.current || !isOpen) return;
    } else if (!isOpen && !inline) {
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'mark_seen', sessionId, role: 'visitor' }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore mark_seen error
    }
  }, [apiEndpoint, sessionId, isOpen, inline]);

  useEffect(() => {
    markSeenByVisitor();
    if (typeof document === 'undefined') return;
    const onFocusOrVisible = () => markSeenByVisitor();
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);
    return () => {
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [isOpen, inline, markSeenByVisitor, messagesLength]);

  const notifyIncomingAgentMessage = useCallback(
    (msgText?: string) => {
      if (!inline) setIsOpen(true);

      if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        try {
          window.parent.postMessage(
            {
              type: 'MPH_OPEN_POPUP',
              reason: 'incoming_message',
              advisorPersona,
              advisorName,
              text: msgText || '',
              timestamp: Date.now(),
            },
            '*'
          );
        } catch (e) {
          console.warn('[ChatWidget] Could not dispatch postMessage to parent:', e);
        }
      }

      playMessageChime();
    },
    [inline, setIsOpen, advisorPersona, advisorName]
  );

  const handleHostOpenState = useCallback(() => {
    hasParentConfirmedStateRef.current = true;
  }, []);

  return {
    emitVisitorTyping,
    markSeenByVisitor,
    notifyIncomingAgentMessage,
    handleHostOpenState,
    playMessageChime,
  };
}
