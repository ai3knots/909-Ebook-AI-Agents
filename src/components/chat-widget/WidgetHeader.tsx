'use client';

import React from 'react';
import { Sparkles, ChevronDown, RotateCcw } from 'lucide-react';
import { LIVE_CHAT_ADVISOR, LiveChatAdvisorPersona } from '@/lib/liveChatAdvisorConfig';
import type { ActiveCallBannerState } from './types';
import { useAdvisorAvatarSrc } from './advisorAvatarContext';

export const AgentAvatar = ({
  size = 'md',
}: {
  size?: 'sm' | 'md';
  persona?: LiveChatAdvisorPersona;
}) => {
  const avatarSrc = useAdvisorAvatarSrc();
  const bgGrad = 'bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800';
  const borderRing = 'border-blue-300/40 ring-blue-400/50 shadow-[0_0_15px_rgba(59,130,246,0.4)]';
  const sizeClass =
    size === 'sm' ? 'w-8 h-8 text-xs shadow-md mt-0.5 border' : 'w-10 h-10 text-sm ring-2';

  return (
    <div
      className={`${sizeClass} rounded-full flex-shrink-0 ${bgGrad} flex items-center justify-center text-white font-black ${borderRing} tracking-wider overflow-hidden relative`}
    >
      <img
        src={avatarSrc}
        alt="Advisor"
        className="w-full h-full object-cover object-top"
        onError={(e) => {
          (e.currentTarget as HTMLElement).style.display = 'none';
        }}
      />
    </div>
  );
};

export function WidgetFloatingLauncher({
  advisorName,
  advisorPersona,
  onOpen,
}: {
  advisorName: string;
  advisorPersona: LiveChatAdvisorPersona;
  onOpen: () => void;
}) {
  return (
    <button
      onClick={onOpen}
      className="fixed bottom-20 md:bottom-6 right-3 sm:right-6 z-50 group flex items-center gap-2.5 sm:gap-3 pl-2.5 sm:pl-3 pr-4 sm:pr-5 py-2.5 sm:py-3 rounded-full bg-[color:var(--wt-shell)] text-white shadow-[0_10px_30px_rgba(var(--wt-glow),0.25)] hover:shadow-[0_12px_35px_rgba(var(--wt-glow),0.4)] hover:scale-[1.03] transition-all duration-300 border border-[color:var(--wt-accent)]/40 cursor-pointer"
      aria-label={`Open ${advisorName} Live Chat`}
    >
      <div className="relative">
        <AgentAvatar size="md" persona={advisorPersona} />
        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-400 rounded-full ring-2 ring-slate-900 animate-pulse" />
      </div>
      <div className="flex flex-col text-left">
        <span className="text-xs font-extrabold text-white tracking-tight flex items-center gap-1.5">
          {advisorName}{' '}
          <span
            className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${
              advisorPersona === 'alex'
                ? 'text-blue-400 bg-blue-500/20 border-blue-400/30'
                : 'text-[color:var(--wt-accent-light)] bg-[color:var(--wt-accent)]/20 border-[color:var(--wt-accent-light)]/30'
            }`}
          >
            Advisor
          </span>
        </span>
        <span className="text-[11px] text-slate-300 font-medium">Author Consultant • Online</span>
      </div>
    </button>
  );
}

export function WidgetHeader({
  advisorName,
  advisorPersona,
  companyName,
  inline,
  isClearChatVisible,
  activeCallBanner,
  onClearChat,
  onMinimize,
  onDismissCallBanner,
}: {
  advisorName: string;
  advisorPersona: LiveChatAdvisorPersona;
  companyName: string;
  inline: boolean;
  isClearChatVisible: boolean;
  activeCallBanner: ActiveCallBannerState | null;
  onClearChat: () => void;
  onMinimize: () => void;
  onDismissCallBanner: () => void;
}) {
  const avatarSrc = useAdvisorAvatarSrc();
  return (
    <>
      <div
        className={`bg-gradient-to-r from-[color:var(--wt-header-from)] via-[color:var(--wt-header-via)] to-[color:var(--wt-header-from)] text-white px-5 py-4 flex items-center justify-between border-b ${
          advisorPersona === 'alex' ? 'border-blue-500/30' : 'border-[color:var(--wt-accent)]/30'
        } shadow-sm flex-shrink-0`}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <AgentAvatar size="md" persona={advisorPersona} />
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-400 rounded-full ring-2 ring-slate-900 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-sm text-white tracking-tight">{advisorName}</h3>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  advisorPersona === 'alex'
                    ? 'bg-blue-500/20 text-blue-400 border-blue-400/30'
                    : 'bg-[color:var(--wt-accent)]/20 text-[color:var(--wt-accent-light)] border-[color:var(--wt-accent-light)]/30'
                }`}
              >
                <Sparkles
                  className={`w-2.5 h-2.5 mr-1 ${
                    advisorPersona === 'alex' ? 'text-blue-400' : 'text-[color:var(--wt-accent-light)]'
                  }`}
                />{' '}
                Author Consultant
              </span>
            </div>
            <p className="text-[11px] text-slate-300 font-medium">
              {companyName}
            </p>
          </div>
        </div>

        <div className={`flex items-center gap-2 ${inline && isClearChatVisible ? 'pr-10' : ''}`}>
          {isClearChatVisible && (
            <button
              onClick={onClearChat}
              title="Clear Chat & Reset DB (Testing Mode)"
              className="px-2.5 py-1 rounded-lg text-slate-300 hover:text-[color:var(--wt-accent-light)] hover:bg-slate-800/80 transition-all flex items-center gap-1.5 cursor-pointer border border-slate-700/60 text-[11px] font-semibold bg-slate-900/80 shadow-sm"
            >
              <RotateCcw className="w-3 h-3 text-[color:var(--wt-accent-light)]" />
              <span>Clear Chat</span>
            </button>
          )}

          {!inline && (
            <button
              onClick={onMinimize}
              title="Minimize Chat"
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/80 transition-all cursor-pointer"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {activeCallBanner?.isCalling && (
        <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-950 text-white px-4 py-2.5 flex items-center justify-between border-b border-blue-500/40 shadow-inner flex-shrink-0 animate-in slide-in-from-top-1 duration-200">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <div className="w-8 h-8 rounded-full overflow-hidden border border-blue-400 ring-2 ring-blue-500/50 shadow-sm flex-shrink-0">
                <img
                  src={avatarSrc}
                  alt={`${advisorName} Advisor`}
                  className="w-full h-full object-cover object-top"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full ring-2 ring-slate-950 animate-ping" />
            </div>
            <div>
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>{advisorName} is dialing your phone...</span>
                <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 text-[9px] rounded-full border border-emerald-400/40 animate-pulse font-mono font-bold tracking-wider">
                  DIALING
                </span>
              </div>
              <div className="text-[10px] text-slate-300">
                {activeCallBanner.phone
                  ? `Ringing ${activeCallBanner.phone} • Please answer incoming call`
                  : 'Please answer the incoming call on your device'}
              </div>
            </div>
          </div>
          <button
            onClick={onDismissCallBanner}
            className="text-slate-400 hover:text-white p-1 rounded-md text-xs cursor-pointer"
            title="Dismiss Call Notice"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
}
