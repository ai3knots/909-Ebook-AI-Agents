'use client';

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

export type HistoryLoadState = 'idle' | 'loading' | 'done' | 'unauthorized' | 'error';

type Setter = Dispatch<SetStateAction<any[]>>;

function sessionKey(c: any): string {
  return String(c?.senderPsid || c?._id || '');
}

/** Appends older items, skipping any already present (live updates may have added them). */
function appendMissing(prev: any[], incoming: any[], keyOf: (x: any) => string): any[] {
  if (!incoming.length) return prev;
  const seen = new Set(prev.map(keyOf));
  const fresh = incoming.filter((x) => {
    const key = keyOf(x);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return fresh.length ? [...prev, ...fresh] : prev;
}

/**
 * /live-stats renders the recent window first. Older sessions (and their leads/calls) are pulled
 * once, only when the chosen date range reaches past that window (7d, 30d, All, custom), so the
 * default Today/Yesterday views never download the full history.
 */
export function useLiveStatsHistory(params: {
  historyBefore?: string;
  setChats: Setter;
  setLeads: Setter;
  setCalls: Setter;
  /** True once the selected date range needs sessions older than the first window. */
  needed: boolean;
}): HistoryLoadState {
  const { historyBefore, setChats, setLeads, setCalls, needed } = params;
  const [state, setState] = useState<HistoryLoadState>('idle');
  const shouldLoad = Boolean(historyBefore) && needed;

  useEffect(() => {
    if (!shouldLoad || !historyBefore) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(`/api/live-stats/history?before=${encodeURIComponent(historyBefore)}`);
        if (cancelled) return;
        if (res.status === 401) return setState('unauthorized');
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data?.success) return setState('error');

        setChats((prev) => appendMissing(prev, data.chats || [], sessionKey));
        setLeads((prev) => appendMissing(prev, data.leads || [], (l) => String(l?._id || '')));
        setCalls((prev) => appendMissing(prev, data.calls || [], (c) => String(c?._id || '')));
        setState('done');
      } catch {
        if (!cancelled) setState('error');
      }
    })();

    return () => {
      cancelled = true;
    };
    // Once loaded (or failed) it stays; switching back to Today doesn't refetch.
  }, [shouldLoad, historyBefore, setChats, setLeads, setCalls]);

  // Requested but not finished yet = loading (no synchronous setState inside the effect).
  return shouldLoad && state === 'idle' ? 'loading' : state;
}
