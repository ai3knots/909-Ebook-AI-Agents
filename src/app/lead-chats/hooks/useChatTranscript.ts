'use client';

import { useCallback, useEffect, useState } from 'react';
import type { InboxTranscript } from '@/services/leadChat/leadChatTranscript.service';

interface TranscriptState {
  chatId: string;
  transcript: InboxTranscript | null;
  error: string;
}

async function fetchTranscript(chatId: string): Promise<TranscriptState> {
  try {
    const res = await fetch(`/api/lead-chats/${chatId}`, { cache: 'no-store' });
    // A server error can come back as an HTML page; never show a JSON parse error to the team.
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(`Could not load the chat (server error ${res.status}). Please try again.`);
    if (!res.ok || !data.success) throw new Error(data.error || 'Could not load the chat');
    return { chatId, transcript: data as InboxTranscript, error: '' };
  } catch (err) {
    return { chatId, transcript: null, error: err instanceof Error ? err.message : 'Could not load the chat' };
  }
}

/**
 * Loads one chat's transcript for the drawer; `reload()` refetches it (e.g. on a new message).
 * State is keyed by chat id, so switching chats never shows the previous chat's messages.
 */
export function useChatTranscript(chatId: string | null) {
  const [state, setState] = useState<TranscriptState | null>(null);

  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    fetchTranscript(chatId).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  const reload = useCallback(() => {
    if (chatId) void fetchTranscript(chatId).then(setState);
  }, [chatId]);

  const setAgentEnabled = useCallback((agentEnabled: boolean) => {
    setState((prev) => (prev?.transcript ? { ...prev, transcript: { ...prev.transcript, agentEnabled } } : prev));
  }, []);

  const current = state && state.chatId === chatId ? state : null;
  return { transcript: current?.transcript ?? null, error: current?.error ?? '', reload, setAgentEnabled };
}
