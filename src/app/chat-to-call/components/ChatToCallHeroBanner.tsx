'use client';

import React from 'react';
import { Sparkles, ShieldCheck, RefreshCw, Globe, MessageCircle } from 'lucide-react';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';

interface ChatToCallHeroBannerProps {
  channel: 'live' | 'smm';
  onChannelChange: (channel: 'live' | 'smm') => void;
  onResetChat: () => void;
}

export default function ChatToCallHeroBanner({
  channel,
  onChannelChange,
  onResetChat,
}: ChatToCallHeroBannerProps) {
  const isLive = channel === 'live';

  return (
    <div className="space-y-4">
      {/* Top Channel Switcher Tabs */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-1.5 flex flex-col sm:flex-row gap-2 shadow-2xl">
        <button
          type="button"
          onClick={() => onChannelChange('live')}
          className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2.5 font-bold text-xs sm:text-sm transition-all cursor-pointer ${
            isLive
              ? 'bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 text-white shadow-lg shadow-amber-500/25 ring-2 ring-amber-400/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Globe className="w-4 h-4 flex-shrink-0" />
          <span className="font-extrabold tracking-tight">Website Live Chat Lab</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
            isLive ? 'bg-black/25 text-white' : 'bg-slate-800 text-slate-400'
          }`}>
            Live Rates ($299–$2,999) • Direct JSON
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChannelChange('smm')}
          className={`flex-1 py-3 px-4 rounded-xl flex items-center justify-center gap-2.5 font-bold text-xs sm:text-sm transition-all cursor-pointer ${
            !isLive
              ? 'bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-700 text-white shadow-lg shadow-indigo-500/25 ring-2 ring-indigo-400/40'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <MessageCircle className="w-4 h-4 flex-shrink-0" />
          <span className="font-extrabold tracking-tight">SMM Social Chat Lab</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
            !isLive ? 'bg-black/25 text-white' : 'bg-slate-800 text-slate-400'
          }`}>
            SMM Rates ($199–$599) • Meta 30s Delay
          </span>
        </button>
      </div>

      {/* Banner Content */}
      <div className={`relative overflow-hidden rounded-3xl p-6 lg:p-7 border shadow-xl transition-all ${
        isLive
          ? 'bg-gradient-to-r from-slate-900 via-amber-950/40 to-slate-900 border-amber-500/30 shadow-[0_20px_50px_rgba(245,158,11,0.12)]'
          : 'bg-gradient-to-r from-slate-900 via-indigo-950/60 to-slate-900 border-indigo-500/30 shadow-[0_20px_50px_rgba(99,102,241,0.15)]'
      }`}>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border ${
              isLive
                ? 'bg-amber-500/15 border-amber-400/30 text-amber-400'
                : 'bg-indigo-500/15 border-indigo-400/30 text-indigo-400'
            }">
              <Sparkles className="w-3.5 h-3.5" />
              {isLive ? 'Website PPC Live Chat Pipeline Sandbox' : 'Social Media Messenger Pipeline Sandbox'}
            </div>
            <h1 className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight flex items-center gap-3">
              {isLive ? `${LIVE_CHAT_ADVISOR.name} Website Live Chat & Call Lab` : 'Emma SMM Messenger & Chat-to-Call Lab'}
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm max-w-2xl leading-relaxed">
              {isLive
                ? `Direct JSON response (~300ms) with Live Chat rates ($299 ballpark, $699 / $999 / $1,799). When contact details are collected, ${LIVE_CHAT_ADVISOR.name} autonomously initiates the dedicated Live Chat Voice Agent.`
                : 'Simulating Meta Messenger (22s silent pause + 8s typing dots) with SMM rates ($199 ballpark, $199 / $399 / $599). Emma autonomously dials the dedicated SMM Voice Agent.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-medium text-emerald-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              {isLive ? 'Live Web Chat Segregated Engine' : 'Live Messenger Protected Engine'}
            </div>
            <button
              type="button"
              onClick={onResetChat}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold shadow-md transition-all active:scale-95 cursor-pointer ${
                isLive ? 'bg-amber-600 hover:bg-amber-500' : 'bg-indigo-600 hover:bg-indigo-500'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reset {isLive ? 'Live Chat' : 'SMM Chat'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
