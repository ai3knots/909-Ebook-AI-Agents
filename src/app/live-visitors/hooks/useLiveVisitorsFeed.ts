'use client';

import { useCallback, useEffect, useState } from 'react';
import { isVisitorCurrentlyOnline } from '@/app/new-live-chat/components/types';

/** Events that change who is online or what they're doing. */
const VISITOR_EVENTS = new Set([
  'VISITOR_ARRIVED',
  'VISITOR_REVISIT',
  'VISITOR_STAY_UPDATE',
  'VISITOR_EXIT',
  'CHAT_MESSAGE_ADDED',
  'WIDGET_STATE_CHANGED',
]);
const REFETCH_DEBOUNCE_MS = 1500;
const TICK_MS = 5000;
const SAFETY_REFETCH_MS = 30_000;

/**
 * Live list of visitors on the site. The admin event stream (already limited to the active brand)
 * triggers a debounced refetch of the small /api/live-visitors list; a 5 s tick keeps "time on
 * site" moving and drops visitors who went quiet (they're history now, in Live Stats).
 */
export function useLiveVisitorsFeed(initialVisitors: any[], serverNowMs: number) {
  const [visitors, setVisitors] = useState<any[]>(initialVisitors);
  const [offsetMs] = useState(() => serverNowMs - Date.now());
  const [nowMs, setNowMs] = useState(serverNowMs);
  const [connected, setConnected] = useState(false);

  const refetch = useCallback(() => {
    fetch('/api/live-visitors', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.visitors)) setVisitors(data.visitors);
      })
      .catch(() => {
        // keep the current list; the next event or safety refetch retries
      });
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        refetch();
      }, REFETCH_DEBOUNCE_MS);
    };

    const source = new EventSource('/api/new-live-chat/stream');
    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);
    source.onmessage = (message) => {
      try {
        const event = JSON.parse(message.data) as { type?: string };
        if (event.type && VISITOR_EVENTS.has(event.type)) schedule();
      } catch {
        // keepalive or malformed frame
      }
    };
    const safety = setInterval(refetch, SAFETY_REFETCH_MS);

    return () => {
      source.close();
      clearInterval(safety);
      if (timer) clearTimeout(timer);
    };
  }, [refetch]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now() + offsetMs), TICK_MS);
    return () => clearInterval(tick);
  }, [offsetMs]);

  const online = visitors.filter((visitor) => isVisitorCurrentlyOnline(visitor, nowMs));
  return { visitors: online, nowMs, connected };
}
