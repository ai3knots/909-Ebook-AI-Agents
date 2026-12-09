'use client';

import { useEffect, useRef } from 'react';

interface UseWidgetRemoteBridgeOptions {
  sessionId: string;
  apiEndpoint: string;
  inline: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  onRemoteOpened?: () => void;
  onVisibilityOrFocus?: () => void;
  onHostOpenState?: (open: boolean) => void;
  onIncomingOutboundMessage?: (latestText?: string) => void;
}

/**
 * Keeps widget open/minimized state synchronized with parent embed (widget.js) and backend,
 * and listens for real-time admin "Open Widget" & outbound message commands via session-scoped SSE.
 */
export function useWidgetRemoteBridge({
  sessionId,
  apiEndpoint,
  inline,
  isOpen,
  setIsOpen,
  onRemoteOpened,
  onVisibilityOrFocus,
  onHostOpenState,
  onIncomingOutboundMessage,
}: UseWidgetRemoteBridgeOptions) {
  const isIframeRef = useRef(false);
  const lastRemoteCmdRef = useRef<string>('');
  const prevOpenRef = useRef<boolean>(isOpen);
  const onIncomingRef = useRef(onIncomingOutboundMessage);
  onIncomingRef.current = onIncomingOutboundMessage;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    isIframeRef.current = window.parent !== window;

    try {
      const savedCmd = sessionStorage.getItem('mph_last_remote_open_cmd') || '';
      if (savedCmd) lastRemoteCmdRef.current = savedCmd;
    } catch { }
  }, []);

  const triggerRemoteOpen = (commandId?: string) => {
    if (commandId && lastRemoteCmdRef.current === commandId) return;
    if (commandId) {
      lastRemoteCmdRef.current = commandId;
      try {
        sessionStorage.setItem('mph_last_remote_open_cmd', commandId);
      } catch { }
    }

    setIsOpen(true);
    onHostOpenState?.(true);
    onRemoteOpened?.();

    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(
          {
            type: 'MPH_OPEN_POPUP',
            reason: 'admin_remote_open',
            commandId,
            timestamp: Date.now(),
          },
          '*'
        );
      } catch { }
    }
  };

  // Sync parent embed postMessage state + notify parent iframe ready
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleParentMessage = (event: MessageEvent) => {
      const data = event?.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'MPH_WIDGET_OPENED') {
        onHostOpenState?.(true);
        setIsOpen(true);
        onVisibilityOrFocus?.();
      } else if (data.type === 'MPH_WIDGET_MINIMIZED') {
        onHostOpenState?.(false);
        setIsOpen(false);
      }
    };

    window.addEventListener('message', handleParentMessage);
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'MPH_CHAT_READY', timestamp: Date.now() }, '*');
      } catch { }
    }

    return () => {
      window.removeEventListener('message', handleParentMessage);
    };
  }, [setIsOpen, onVisibilityOrFocus, onHostOpenState]);

  // Report standalone widget open/minimize transitions (widget.js reports embed wrapper transitions)
  useEffect(() => {
    if (inline || isIframeRef.current || !sessionId) {
      prevOpenRef.current = isOpen;
      return;
    }
    if (prevOpenRef.current === isOpen) return;
    prevOpenRef.current = isOpen;

    try {
      fetch(apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'widget_state',
          sessionId,
          widgetIsOpen: isOpen,
          widgetState: isOpen ? 'open' : 'minimized',
          event: isOpen ? 'widget_opened' : 'widget_closed',
        }),
        keepalive: true,
      }).catch(() => { });
    } catch { }
  }, [isOpen, inline, sessionId, apiEndpoint]);

  // Subscribe to session-scoped SSE channel so Admin "Open Widget" triggers immediately (<100ms)
  useEffect(() => {
    if (!sessionId || typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }

    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let isDisposed = false;

    const connect = () => {
      if (isDisposed) return;
      try {
        es = new EventSource(`/api/new-live-chat/stream?sessionId=${encodeURIComponent(sessionId)}`);
        es.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload?.type === 'ADMIN_OPEN_WIDGET' && payload.sessionId === sessionId) {
              triggerRemoteOpen(payload.commandId);
            } else if (
              payload?.type === 'CHAT_MESSAGE_ADDED' &&
              payload.sessionId === sessionId &&
              (payload.latestRole === 'admin' || payload.latestRole === 'agent')
            ) {
              setIsOpen(true);
              onRemoteOpened?.();
              if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
                try {
                  window.parent.postMessage(
                    {
                      type: 'MPH_OPEN_POPUP',
                      reason: 'incoming_message',
                      text: payload.latestMessageText || '',
                      timestamp: Date.now(),
                    },
                    '*'
                  );
                } catch { }
              }
              onIncomingRef.current?.(payload.latestMessageText);
            }
          } catch { }
        };
        es.onerror = () => {
          if (es) {
            es.close();
            es = null;
          }
          if (!isDisposed) {
            reconnectTimer = setTimeout(connect, 5000);
          }
        };
      } catch { }
    };

    connect();

    return () => {
      isDisposed = true;
      if (es) es.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [sessionId]);

  return {
    handleServerRemoteOpenCommand: triggerRemoteOpen,
  };
}

