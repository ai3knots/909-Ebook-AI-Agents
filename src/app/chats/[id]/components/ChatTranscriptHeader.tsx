'use client';

import React from 'react';
import {
  MessageCircle,
  Globe,
  Copy,
  Check,
  CheckCheck,
  Bot,
  BotOff
} from 'lucide-react';
import { formatSeenTime } from './ChatMessageItem';
import WidgetStatusControlBadge from '@/components/live-widget/WidgetStatusControlBadge';

function InstagramIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

interface ChatTranscriptHeaderProps {
  platform: 'messenger' | 'instagram' | 'web';
  chat?: any;
  now?: number;
  messageCount: number;
  isOngoing: boolean;
  agentEnabled: boolean;
  globalEmmaEnabled: boolean;
  isTogglingAgent: boolean;
  onToggleAgent: () => void;
  onCopyTranscript: () => void;
  copied: boolean;
  lastSeenAt?: string | Date | null;
  widgetState?: 'opened' | 'minimized';
}

export default function ChatTranscriptHeader({
  platform,
  chat,
  now,
  messageCount,
  isOngoing,
  agentEnabled,
  globalEmmaEnabled,
  isTogglingAgent,
  onToggleAgent,
  onCopyTranscript,
  copied,
  lastSeenAt,
  widgetState,
}: ChatTranscriptHeaderProps) {
  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  return (
    <div
      className={`px-4 sm:px-6 py-4 border-b space-y-3 ${isMessenger
        ? 'bg-gradient-to-r from-blue-50/90 via-sky-50/40 to-white border-blue-100'
        : isInstagram
          ? 'bg-gradient-to-r from-pink-50/70 via-purple-50/30 to-white border-pink-100'
          : 'bg-slate-50/70 border-slate-200/80'
        }`}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          {isMessenger ? (
            <div className="w-8 h-8 rounded-full bg-[#0084FF] text-white flex items-center justify-center shadow-sm shrink-0">
              <MessageCircle size={17} />
            </div>
          ) : isInstagram ? (
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <InstagramIcon className="w-4 h-4 text-white" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Globe size={17} />
            </div>
          )}

          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
                {isMessenger
                  ? 'Meta Messenger Conversation'
                  : isInstagram
                    ? 'Instagram Direct Message'
                    : 'Website Live Chat'}
              </h3>
              {isMessenger && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-[#0084FF]">
                  Messenger
                </span>
              )}
              {isInstagram && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-pink-100 text-pink-700">
                  Direct DM
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium flex-wrap mt-0.5">
              <span>{messageCount} messages recorded</span>
              <span>·</span>
              {lastSeenAt ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60 shadow-2xs">
                  <CheckCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Author Seen {formatSeenTime(lastSeenAt)}</span>
                </span>
              ) : (
                <span className="text-slate-400">
                  {isOngoing ? 'Active now' : 'Awaiting read receipt'}
                </span>
              )}
              {platform === 'web' && (
                widgetState === 'minimized' ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    minimized
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    chat open
                  </span>
                )
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {platform === 'web' && chat && (
            <WidgetStatusControlBadge chat={chat} now={now} />
          )}

          <button
            onClick={onCopyTranscript}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 shadow-2xs transition-all cursor-pointer"
            title="Copy entire conversation transcript"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
            <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy Full Transcript'}</span>
            <span className="sm:hidden">{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {!globalEmmaEnabled && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5">
          <p className="text-xs font-extrabold text-rose-900">AI Advisor is paused globally</p>
          <p className="text-[11px] text-rose-700">
            This chat will not get auto-replies until you turn the AI advisor back on globally. You can reply live from CRM below.
          </p>
        </div>
      )}

      {/* AI Auto-Reply vs Human Takeover Toggle Card */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border px-3 py-2.5 ${agentEnabled
          ? 'bg-emerald-50/90 border-emerald-200/90'
          : 'bg-rose-50/90 border-rose-200/90'
          }`}
      >
        <div>
          <p className={`text-xs font-extrabold ${agentEnabled ? 'text-emerald-900' : 'text-rose-900'}`}>
            {agentEnabled ? 'AI Auto-Reply Active' : 'Human Takeover Active'}
          </p>
          <p className={`text-[11px] ${agentEnabled ? 'text-emerald-700' : 'text-rose-700'}`}>
            {agentEnabled
              ? `AI advisor is actively answering this ${isInstagram ? 'Instagram' : isMessenger ? 'Messenger' : 'Live Chat'
              } author. Click to take over.`
              : `AI advisor is paused for this author. Messages you send below will be delivered live.`}
          </p>
        </div>
        <button
          onClick={onToggleAgent}
          disabled={isTogglingAgent}
          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border shadow-xs transition-all disabled:opacity-50 whitespace-nowrap cursor-pointer ${agentEnabled
            ? 'bg-white text-rose-800 border-rose-200 hover:bg-rose-100'
            : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-100'
            }`}
        >
          {agentEnabled ? <BotOff className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
          <span>{agentEnabled ? 'Pause AI / Take over this chat' : 'Resume AI on this chat'}</span>
        </button>
      </div>
    </div>
  );
}
