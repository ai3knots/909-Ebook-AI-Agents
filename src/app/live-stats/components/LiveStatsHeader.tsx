'use client';

import React from 'react';
import Link from 'next/link';
import { BarChart3, Bot, Radio, RefreshCw } from 'lucide-react';
import ChatFollowUpsSettingsButton from '@/components/live-chat/ChatFollowUpsSettingsButton';

interface LiveStatsHeaderProps {
  sseConnected: boolean;
  onlineVisitorsCount: number;
  liveAlertsEnabled: boolean;
  onToggleLiveAlerts: () => void;
  currentTimeStr: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export default function LiveStatsHeader({
  sseConnected,
  onlineVisitorsCount,
  liveAlertsEnabled,
  onToggleLiveAlerts,
  currentTimeStr,
  isRefreshing,
  onRefresh,
}: LiveStatsHeaderProps) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
      <div>
        <div className="flex flex-wrap items-center gap-3 mb-1">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-700 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
            <BarChart3 className="text-white w-5 h-5" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Live Stats &amp; Visitor Discovery
          </h1>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                sseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-indigo-500 animate-pulse'
              }`}
            />
            {sseConnected ? 'Live Stream Connected' : 'Real-Time Visitor Tracking'}
          </span>
          {onlineVisitorsCount > 0 && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-500 text-white shadow-xs flex items-center gap-1.5 animate-pulse">
              <span className="w-2 h-2 rounded-full bg-white" />
              {onlineVisitorsCount} Online Right Now
            </span>
          )}
        </div>
        <p className="text-slate-500 text-xs sm:text-sm font-medium">
          Verify Google Ads clicks, website visitors, country flags, stay durations, same-day re-visits, and Visitor-to-Chat conversion ratios.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleLiveAlerts}
          className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition-colors cursor-pointer flex items-center gap-1.5 ${
            liveAlertsEnabled
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
              : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
          }`}
          title="Get instant real-time notification & sound even when a visitor lands for 1 second"
        >
          <span>{liveAlertsEnabled ? '🔔' : '🔕'}</span>
          <span>Live Alerts: {liveAlertsEnabled ? 'ON' : 'OFF'}</span>
        </button>

        <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>🇺🇸 US EST:</span>
          <span className="font-mono text-emerald-300 font-extrabold">{currentTimeStr}</span>
        </div>

        <Link
          href="/live-visitors"
          className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Radio className="w-4 h-4 text-emerald-600" />
          <span>Who&apos;s on the site now</span>
        </Link>

        <Link
          href="/new-live-chat"
          className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Bot className="w-4 h-4 text-amber-600" />
          <span>Open Live Chat Hub</span>
        </Link>

        <ChatFollowUpsSettingsButton />

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 shadow-xs transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>
    </div>
  );
}
