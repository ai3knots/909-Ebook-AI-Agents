'use client';

import React from 'react';
import { SearchInput } from '@/components/ui';

interface LiveStatsViewTabsBarProps {
  visitorStats: {
    totalVisitors: number;
    visitedOnly: number;
    engagedChats: number;
    googleAdsVisitors: number;
    leadsCapturedCount: number;
  };
  chattedNoLeadCount: number;
  chatFilter: string;
  discoverySubFilter: string;
  onSelectDiscovery: (sub: 'all_visitors' | 'visited_only' | 'chatted_no_lead' | 'google_ads') => void;
  onSelectChatFilter: (filter: 'all' | 'lead_captured') => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
}

export default function LiveStatsViewTabsBar({
  visitorStats,
  chattedNoLeadCount,
  chatFilter,
  discoverySubFilter,
  onSelectDiscovery,
  onSelectChatFilter,
  searchQuery,
  onSearchChange,
}: LiveStatsViewTabsBarProps) {
  const tabs = [
    {
      id: 'all_visitors',
      label: `All Site Visitors (${visitorStats.totalVisitors})`,
      onClick: () => onSelectDiscovery('all_visitors'),
      active: chatFilter === 'discovery' && discoverySubFilter === 'all_visitors',
    },
    {
      id: 'visited_only',
      label: `Visited Only • No Chat (${visitorStats.visitedOnly})`,
      onClick: () => onSelectDiscovery('visited_only'),
      active: chatFilter === 'discovery' && discoverySubFilter === 'visited_only',
    },
    {
      id: 'engaged_chats',
      label: `Engaged in Chat (${visitorStats.engagedChats})`,
      onClick: () => onSelectChatFilter('all'),
      active: chatFilter === 'all',
    },
    {
      id: 'chatted_no_lead',
      label: `Chatted • No Lead Yet (${chattedNoLeadCount})`,
      onClick: () => onSelectDiscovery('chatted_no_lead'),
      active: chatFilter === 'discovery' && discoverySubFilter === 'chatted_no_lead',
    },
    {
      id: 'google_ads',
      label: `🎯 Google Ads / UTM (${visitorStats.googleAdsVisitors})`,
      onClick: () => onSelectDiscovery('google_ads'),
      active: chatFilter === 'discovery' && discoverySubFilter === 'google_ads',
    },
    {
      id: 'lead_captured',
      label: `Lead Captured (${visitorStats.leadsCapturedCount})`,
      onClick: () => onSelectChatFilter('lead_captured'),
      active: chatFilter === 'lead_captured',
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">
          Visitor View:
        </span>
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            onClick={tab.onClick}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              tab.active
                ? 'bg-indigo-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <SearchInput
        value={searchQuery}
        onChange={onSearchChange}
        placeholder="Search IP, country, city, campaign, URL..."
        ariaLabel="Search visitors"
        className="w-full lg:w-80 lg:flex-none"
      />
    </div>
  );
}
