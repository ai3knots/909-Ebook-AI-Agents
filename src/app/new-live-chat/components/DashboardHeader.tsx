'use client';

import React from 'react';
import Link from 'next/link';
import {
  Bot,
  Sparkles,
  Clock,
  PhoneCall,
  Settings,
  RefreshCw,
  ExternalLink,
  BarChart3,
  MessageCircle,
  Calendar,
  Users,
} from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import type { WidgetControllerConfig } from '@/lib/widgetControllerConfig';
import WidgetModeSwitch from '@/components/widget/WidgetModeSwitch';
import ChatFollowUpsSettingsButton from '@/components/live-chat/ChatFollowUpsSettingsButton';
import { MainTabType, VisitorStats } from './types';

interface DashboardHeaderProps {
  runtimeConfig: NewLiveChatRuntimeConfig;
  widgetConfig: WidgetControllerConfig;
  isRefreshing: boolean;
  onRefresh: () => void;
  activeTab: MainTabType;
  setActiveTab: (tab: MainTabType) => void;
  visitorStats: VisitorStats;
  callsCount: number;
  scheduledCount: number;
  leadsCount: number;
  /** False for brands without AI calls: hides call, widget-mode, model and settings controls. */
  callTools?: boolean;
}

export default function DashboardHeader({
  runtimeConfig,
  widgetConfig,
  isRefreshing,
  onRefresh,
  activeTab,
  setActiveTab,
  visitorStats,
  callsCount,
  scheduledCount,
  leadsCount,
  callTools = true,
}: DashboardHeaderProps) {
  return (
    <>
      {/* Top Operational Header + Gear Configuration Icon */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25 shrink-0">
              <Bot className="text-white w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              New Live Chat Hub
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Chat Active
            </span>
          </div>
          <p className="text-slate-500 text-xs sm:text-sm font-medium">
            {callTools
              ? 'Unified management for Website Live Chats, Voice Calls, and Live-Chat-only Leads.'
              : 'Website live chats and the leads they captured.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {callTools && (
            <>
          {/* Website Conditional Widget Switch (AI vs Human) */}
          <WidgetModeSwitch initialConfig={widgetConfig} variant="light" />

          {/* Active Runtime Config Pill (AI Model + Delay) */}
          <Link
            href="/new-live-chat/settings"
            className="px-3 py-2 rounded-xl bg-amber-50/90 hover:bg-amber-100/80 border border-amber-200/90 text-amber-900 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            title="Click to configure AI Model, Typing Delays & Settings"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span className="font-mono text-[11px]">{runtimeConfig.model}</span>
            <span className="text-amber-400">•</span>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>
              {runtimeConfig.delayEnabled ? `${runtimeConfig.delaySeconds}s Delay` : 'Instant'}
            </span>
          </Link>

          {/* Active ElevenLabs Voice Agent & Outbound Phone Pill */}
          <Link
            href="/new-live-chat/settings"
            className="px-3 py-2 rounded-xl bg-orange-50/90 hover:bg-orange-100/80 border border-orange-200/90 text-orange-950 text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer"
            title="Click to configure ElevenLabs Voice Agent & Outbound Caller ID"
          >
            <PhoneCall className="w-3.5 h-3.5 text-orange-600" />
            <span className="truncate max-w-[130px]">{runtimeConfig.voiceAgentName || 'Michael'}</span>
            <span className="text-orange-300">•</span>
            <span className="font-mono text-[11px] text-orange-800">
              {runtimeConfig.outboundPhoneNumber || '(470) 487-8977'}
            </span>
          </Link>
            </>
          )}

          {/* Live Stats & Visitor Discovery Page Shortcut */}
          <Link
            href="/live-stats"
            className="px-3 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 shadow-xs transition-all flex items-center gap-1.5 text-xs font-extrabold cursor-pointer"
            title="Open Dedicated Live Stats & Visitor Discovery Page"
          >
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <span>Live Stats ({visitorStats.totalVisitors})</span>
          </Link>

          {/* Configuration Gear Link */}
          {callTools && (
          <Link
            href="/new-live-chat/settings"
            className="p-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-amber-400 text-slate-700 hover:text-amber-600 shadow-xs transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            title="Open Live Chat Settings Page"
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">Settings</span>
          </Link>
          )}
          {/* Brands without the full settings page edit the chat opening and follow-ups here. */}
          {!callTools && <ChatFollowUpsSettingsButton advisorName={runtimeConfig.advisorName} />}

          {/* Refresh */}
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 shadow-xs transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
            title="Refresh Records"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {/* Embed Widget Preview */}
          {callTools && (
          <a
            href="/new-live-chat?embed=true"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-colors"
          >
            <span>Embed Widget</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          )}
        </div>
      </div>

      {/* 4 Spacious KPI Summary Cards (Clickable to switch tabs) */}
      <div className={`grid grid-cols-2 gap-4 ${callTools ? 'lg:grid-cols-4' : ''}`}>
        <button
          onClick={() => setActiveTab('chats')}
          className={`p-4 rounded-2xl bg-white border text-left transition-all flex items-center gap-3.5 cursor-pointer ${activeTab === 'chats'
              ? 'border-amber-400 ring-2 ring-amber-500/15 shadow-sm'
              : 'border-slate-200/80 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900">
              {visitorStats.engagedChats}
            </div>
            <div className="text-xs font-medium text-slate-500">Live Web Chats</div>
          </div>
        </button>

        {callTools && (
          <>
        <button
          onClick={() => setActiveTab('calls')}
          className={`p-4 rounded-2xl bg-white border text-left transition-all flex items-center gap-3.5 cursor-pointer ${activeTab === 'calls'
              ? 'border-blue-400 ring-2 ring-blue-500/15 shadow-sm'
              : 'border-slate-200/80 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <PhoneCall className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900">{callsCount}</div>
            <div className="text-xs font-medium text-slate-500">Live Chat Calls</div>
          </div>
        </button>

        <button
          onClick={() => setActiveTab('scheduled')}
          className={`p-4 rounded-2xl bg-white border text-left transition-all flex items-center gap-3.5 cursor-pointer ${activeTab === 'scheduled'
              ? 'border-purple-400 ring-2 ring-purple-500/15 shadow-sm'
              : 'border-slate-200/80 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900">{scheduledCount}</div>
            <div className="text-xs font-medium text-slate-500">Scheduled & Retries</div>
          </div>
        </button>
          </>
        )}

        <button
          onClick={() => setActiveTab('leads')}
          className={`p-4 rounded-2xl bg-white border text-left transition-all flex items-center gap-3.5 cursor-pointer ${activeTab === 'leads'
              ? 'border-emerald-400 ring-2 ring-emerald-500/15 shadow-sm'
              : 'border-slate-200/80 hover:border-slate-300 shadow-xs'
            }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl sm:text-2xl font-black text-slate-900">{leadsCount}</div>
            <div className="text-xs font-medium text-slate-500">Live Chat Leads Only</div>
          </div>
        </button>
      </div>
    </>
  );
}
