'use client';

import React from 'react';
import { Eye, Globe, MessageCircle, Target, TrendingUp } from 'lucide-react';

interface KpiCardButtonProps {
  active: boolean;
  activeClass: string;
  icon: React.ReactNode;
  iconBgClass: string;
  badgeText: string;
  badgeClass: string;
  value: number;
  title: string;
  subtitle: string;
  onClick: () => void;
}

function KpiCardButton({
  active,
  activeClass,
  icon,
  iconBgClass,
  badgeText,
  badgeClass,
  value,
  title,
  subtitle,
  onClick,
}: KpiCardButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`p-5 rounded-2xl bg-white border text-left transition-all cursor-pointer ${
        active ? activeClass : 'border-slate-200/80 hover:border-slate-300 shadow-xs'
      }`}
    >
      <div className="flex items-center justify-between mb-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${iconBgClass}`}>
          {icon}
        </div>
        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${badgeClass}`}>
          {badgeText}
        </span>
      </div>
      <div className="text-2xl sm:text-3xl font-black text-slate-900">{value}</div>
      <div className="text-xs font-bold text-slate-600 mt-0.5">{title}</div>
      <div className="text-[11px] text-slate-400 mt-1">{subtitle}</div>
    </button>
  );
}

interface LiveStatsKpiGridProps {
  visitorStats: {
    totalVisitors: number;
    engagedChats: number;
    visitedOnly: number;
    googleAdsVisitors: number;
    visitorToChatRatio: number;
    chatToLeadRatio: number;
    leadsCapturedCount: number;
  };
  chatFilter: string;
  discoverySubFilter: string;
  onSelectDiscovery: (sub: 'all_visitors' | 'visited_only' | 'google_ads') => void;
  onSelectEngagedChats: () => void;
}

export default function LiveStatsKpiGrid({
  visitorStats,
  chatFilter,
  discoverySubFilter,
  onSelectDiscovery,
  onSelectEngagedChats,
}: LiveStatsKpiGridProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
      <KpiCardButton
        active={chatFilter === 'discovery' && discoverySubFilter === 'all_visitors'}
        activeClass="border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm"
        icon={<Eye className="w-5 h-5" />}
        iconBgClass="bg-indigo-50 text-indigo-600"
        badgeText="100% Tracked"
        badgeClass="uppercase tracking-wider text-indigo-600 bg-indigo-50"
        value={visitorStats.totalVisitors}
        title="Total Site Visitors"
        subtitle="Every page load recorded at 0ms"
        onClick={() => onSelectDiscovery('all_visitors')}
      />

      {/* Conversion Rate Highlight Card */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white border border-indigo-500/30 shadow-sm flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Conversion Rate</span>
            </span>
            <span className="text-xs font-mono font-bold text-emerald-300">
              {visitorStats.engagedChats} / {visitorStats.totalVisitors}
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-400">
            {visitorStats.visitorToChatRatio}%
          </div>
          <div className="text-xs font-bold text-white mt-0.5">Visitor → Chat Ratio</div>
        </div>
        <div className="mt-3">
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, visitorStats.visitorToChatRatio)}%` }}
            />
          </div>
          <div className="text-[10px] text-slate-300 mt-1.5 flex items-center justify-between">
            <span>Chat → Lead Ratio:</span>
            <span className="font-bold text-amber-300">
              {visitorStats.chatToLeadRatio}% ({visitorStats.leadsCapturedCount} Leads)
            </span>
          </div>
        </div>
      </div>

      <KpiCardButton
        active={chatFilter === 'all'}
        activeClass="border-amber-500 ring-2 ring-amber-500/15 shadow-sm"
        icon={<MessageCircle className="w-5 h-5" />}
        iconBgClass="bg-amber-50 text-amber-600"
        badgeText="≥ 1 Message"
        badgeClass="text-amber-700 bg-amber-50"
        value={visitorStats.engagedChats}
        title="Chatted with Advisor"
        subtitle="Active website conversations"
        onClick={onSelectEngagedChats}
      />

      <KpiCardButton
        active={chatFilter === 'discovery' && discoverySubFilter === 'visited_only'}
        activeClass="border-slate-700 ring-2 ring-slate-500/15 shadow-sm"
        icon={<Globe className="w-5 h-5" />}
        iconBgClass="bg-slate-100 text-slate-700"
        badgeText="0 Messages"
        badgeClass="text-slate-600 bg-slate-100"
        value={visitorStats.visitedOnly}
        title="Visited Only (No Chat)"
        subtitle="Landed on page without chatting"
        onClick={() => onSelectDiscovery('visited_only')}
      />

      <KpiCardButton
        active={chatFilter === 'discovery' && discoverySubFilter === 'google_ads'}
        activeClass="border-blue-500 ring-2 ring-blue-500/15 shadow-sm"
        icon={<Target className="w-5 h-5" />}
        iconBgClass="bg-blue-50 text-blue-600"
        badgeText="🎯 Paid / UTM"
        badgeClass="text-blue-700 bg-blue-50"
        value={visitorStats.googleAdsVisitors}
        title="Google Ads / UTM Clicks"
        subtitle="Matches `gclid` & `utm_*` tags"
        onClick={() => onSelectDiscovery('google_ads')}
      />
    </div>
  );
}
