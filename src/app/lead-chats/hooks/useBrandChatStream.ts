'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

/** Realtime events that change what the inbox shows. */
const REFRESH_EVENTS = new Set([
  'VISITOR_ARRIVED',
  'VISITOR_REVISIT',
  'VISITOR_EXIT',
  'CHAT_MESSAGE_ADDED',
  'CHAT_SEEN',
]);
const REFRESH_DEBOUNCE_MS = 1000;

/**
 * Keeps the inbox live: listens to the admin event stream (already limited to the active brand on
 * the server) and re-renders the page from the server, at most once a second. `onSessionEvent`
 * lets the open chat drawer refresh its transcript when its own visitor writes.
 */
export function useBrandChatStream(onSessionEvent?: (sessionId: string) => void) {
  const router = useRouter();
  const callbackRef = useRef(onSessionEvent);
  useEffect(() => {
    callbackRef.current = onSessionEvent;
  }, [onSessionEvent]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        router.refresh();
      }, REFRESH_DEBOUNCE_MS);
    };

    const source = new EventSource('/api/new-live-chat/stream');
    source.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as { type?: string; sessionId?: string };
        if (!event.type || !REFRESH_EVENTS.has(event.type)) return;
        scheduleRefresh();
        if (event.sessionId) callbackRef.current?.(event.sessionId);
      } catch {
        // ignore malformed or keepalive frames
      }
    };

    return () => {
      source.close();
      if (timer) clearTimeout(timer);
    };
  }, [router]);
}
