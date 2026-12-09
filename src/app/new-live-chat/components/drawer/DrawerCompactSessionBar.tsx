'use client';

import React from 'react';
import { Bot, BotOff, Info } from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';
import WidgetStatusControlBadge from '@/components/live-widget/WidgetStatusControlBadge';

interface DrawerCompactSessionBarProps {
  chatDoc: any;
  runtimeConfig: NewLiveChatRuntimeConfig;
  togglingChatId: string | null;
  onToggleAgent: (chatId: string, currentEnabled: boolean) => void;
  onRemoteOpenWidget?: (sessionId: string) => void;
  openingWidgetSessionId?: string | null;
  onShowVisitorInfo?: () => void;
}

/**
 * Slim single-strip header for the default Chat view inside UnifiedSlideOverDrawer.
 * Keeps live Widget Open/Minimized controls + AI Takeover toggles immediately accessible
 * without pushing the chat messages down behind geo/traceability blocks.
 */
export default function DrawerCompactSessionBar({
  chatDoc,
  runtimeConfig,
  togglingChatId,
  onToggleAgent,
  onRemoteOpenWidget,
  openingWidgetSessionId = null,
  onShowVisitorInfo,
}: DrawerCompactSessionBarProps) {
  const advisorLabel = resolveLiveChatAdvisorName(runtimeConfig?.advisorName);
  const isAgentOn = chatDoc.agentEnabled !== false;
  const shortSid = chatDoc.senderPsid ? `...${String(chatDoc.senderPsid).slice(-10)}` : 'Session';

  return (
    <div
      className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 transition-colors ${
        isAgentOn ? 'bg-emerald-50/75 border-emerald-200/80' : 'bg-rose-50/80 border-rose-200/80'
      }`}
    >
      <div className="flex items-center gap-2 flex-wrap min-w-0">
        <span
          className="font-mono text-[10px] font-bold text-slate-600 bg-white/90 px-2 py-0.5 rounded-md border border-slate-200"
          title={chatDoc.senderPsid}
        >
          {shortSid}
        </span>

        <WidgetStatusControlBadge
          chat={chatDoc}
          onRemoteOpenWidget={onRemoteOpenWidget}
          openingWidgetSessionId={openingWidgetSessionId}
          compact
        />

        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
            isAgentOn
              ? 'bg-emerald-100/90 text-emerald-900 border border-emerald-200'
              : 'bg-rose-100/90 text-rose-900 border border-rose-200'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isAgentOn ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'
            }`}
          />
          <span>{isAgentOn ? `${advisorLabel} Auto-Reply` : 'Human Takeover'}</span>
        </span>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {onShowVisitorInfo && (
          <button
            type="button"
            onClick={onShowVisitorInfo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs transition-colors cursor-pointer"
            title="Inspect Geo, IP, URL, and Traceability logs"
          >
            <Info className="w-3 h-3 text-indigo-500" />
            <span>Visitor Info</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleAgent(chatDoc._id, isAgentOn)}
          disabled={togglingChatId === chatDoc._id}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border shadow-2xs transition-all disabled:opacity-50 whitespace-nowrap cursor-pointer ${
            isAgentOn
              ? 'bg-white text-rose-800 border-rose-300 hover:bg-rose-100'
              : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100'
          }`}
        >
          {isAgentOn ? (
            <>
              <BotOff className="w-3 h-3" />
              <span>Stop {advisorLabel} / Take Over</span>
            </>
          ) : (
            <>
              <Bot className="w-3 h-3" />
              <span>Resume {advisorLabel}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

