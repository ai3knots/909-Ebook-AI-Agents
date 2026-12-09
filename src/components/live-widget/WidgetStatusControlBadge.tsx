'use client';

import React, { useState } from 'react';
import { Loader2, Maximize2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getAuthoritativeNowMs,
  getLiveWidgetState,
} from '@/app/new-live-chat/components/types';

interface WidgetStatusControlBadgeProps {
  chat: any;
  now?: number;
  onRemoteOpenWidget?: (sessionId: string) => Promise<void> | void;
  openingWidgetSessionId?: string | null;
  compact?: boolean;
}

/**
 * Shared live widget open/minimized badge + "Open Widget" remote trigger button.
 * Reused across Live Stats / New Live Chat Drawer AND /chats/[id] Live Room.
 */
export default function WidgetStatusControlBadge({
  chat,
  now,
  onRemoteOpenWidget,
  openingWidgetSessionId = null,
  compact = false,
}: WidgetStatusControlBadgeProps) {
  const [localOpening, setLocalOpening] = useState(false);

  if (!chat || (chat.platform && chat.platform !== 'web')) {
    return null;
  }

  const sessionId: string = chat.senderPsid || '';
  const widgetLive = getLiveWidgetState(chat, now ?? getAuthoritativeNowMs());
  const isOpening =
    localOpening || (Boolean(sessionId) && openingWidgetSessionId === sessionId);

  const handleTriggerOpen = async () => {
    if (!sessionId) return;
    if (onRemoteOpenWidget) {
      await onRemoteOpenWidget(sessionId);
      return;
    }

    setLocalOpening(true);
    try {
      const res = await fetch('/api/new-live-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'admin_open_widget',
          sessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send Open Widget signal');
      }
      toast.success(
        widgetLive.state === 'offline'
          ? 'Open Widget queued (will pop open when visitor reconnects)'
          : 'Open Widget signal sent to visitor!'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not trigger remote widget open');
    } finally {
      setLocalOpening(false);
    }
  };

  const dotClass =
    widgetLive.state === 'open'
      ? 'bg-emerald-500 animate-pulse'
      : widgetLive.state === 'minimized'
        ? 'bg-amber-500'
        : 'bg-slate-400';

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full font-bold border ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
        } ${widgetLive.badgeClass}`}
        title={`Live widget status: ${widgetLive.label}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
        <span>{widgetLive.label}</span>
      </span>

      {sessionId && widgetLive.state !== 'open' && (
        <button
          type="button"
          onClick={handleTriggerOpen}
          disabled={isOpening}
          title={
            widgetLive.state === 'offline'
              ? 'Send Open Widget command (opens immediately if active or on next reconnect)'
              : 'Pop open the minimized chat widget on the visitor screen'
          }
          className={`inline-flex items-center gap-1 rounded-xl font-bold border shadow-2xs transition-all cursor-pointer disabled:opacity-60 bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600 ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
        >
          {isOpening ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Maximize2 className="w-3 h-3" />
          )}
          <span>{isOpening ? 'Opening...' : 'Open Widget'}</span>
        </button>
      )}
    </div>
  );
}

