'use client';

import React, { useMemo } from 'react';
import { Toaster } from 'react-hot-toast';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { useLiveChatDashboard } from '../new-live-chat/hooks/useLiveChatDashboard';
import { DEFAULT_LIVE_STATS_DOMAIN } from '../new-live-chat/components/types';
import type { BrandKey } from '@/lib/brands';
import {
  computeCountryBucketStats,
  computeDeviceStats,
  computeDomainBreakdown,
  countChattedNoLead,
} from './helpers/liveStatsMetrics';
import LiveStatsHeader from './components/LiveStatsHeader';
import LiveStatsFilterBar from './components/LiveStatsFilterBar';
import LiveStatsKpiGrid from './components/LiveStatsKpiGrid';
import LiveStatsViewTabsBar from './components/LiveStatsViewTabsBar';
import LiveStatsBulkBar from './components/LiveStatsBulkBar';
import LiveStatsOverlays from './components/LiveStatsOverlays';
import LiveStatsVisitorTable from './components/LiveStatsVisitorTable';
import { useLiveStatsHistory, type HistoryLoadState } from './hooks/useLiveStatsHistory';

interface LiveStatsClientProps {
  initialChats: any[];
  initialLeads: any[];
  initialCalls: any[];
  initialConfig: NewLiveChatRuntimeConfig;
  initialServerNow?: number;
  historyBefore?: string;
  /** Active workspace brand: its own website domain and saved filters. */
  brandKey: BrandKey;
  defaultDomain: string;
}

const HISTORY_NOTICE: Partial<Record<HistoryLoadState, string>> = {
  loading: 'Loading older history for this date range…',
  unauthorized: 'Showing the last 48 hours. Log in to load older history.',
  error: 'Showing the last 48 hours. Older history failed to load — use Refresh to retry.',
};

export default function LiveStatsClient({
  initialChats,
  initialLeads,
  initialCalls,
  initialConfig,
  initialServerNow,
  historyBefore,
  brandKey,
  defaultDomain,
}: LiveStatsClientProps) {
  const vm = useLiveChatDashboard({
    initialChats,
    initialLeads,
    initialCalls,
    initialConfig,
    initialServerNow,
    initialDomainFilter: defaultDomain || DEFAULT_LIVE_STATS_DOMAIN,
    initialChatFilter: 'discovery',
    initialDateRangePreset: 'today',
    // v2: default range changed to Today; per brand so each workspace keeps its own filters.
    persistStorageKey: `mph_live_stats_filters_v2:${brandKey}`,
    siteBrand: brandKey,
  });

  const historyState = useLiveStatsHistory({
    historyBefore,
    setChats: vm.setChats,
    setLeads: vm.setLeads,
    setCalls: vm.setCalls,
    needed: !['today', 'yesterday'].includes(vm.dateRangePreset),
  });
  const historyNotice = HISTORY_NOTICE[historyState];

  const domainBreakdown = useMemo(
    () => computeDomainBreakdown(vm.dateOnlyFilteredChats),
    [vm.dateOnlyFilteredChats]
  );
  const countryBucketStats = useMemo(
    () => computeCountryBucketStats(vm.domainFilteredChats),
    [vm.domainFilteredChats]
  );
  const deviceStats = useMemo(
    () => computeDeviceStats(vm.dateFilteredChats),
    [vm.dateFilteredChats]
  );
  const chattedNoLeadCount = useMemo(
    () => countChattedNoLead(vm.dateFilteredChats),
    [vm.dateFilteredChats]
  );

  const hasActiveNonDefaultFilter =
    vm.domainFilter !== DEFAULT_LIVE_STATS_DOMAIN ||
    vm.countryFilter !== 'all' ||
    vm.dateRangePreset !== 'all' ||
    vm.chatFilter !== 'discovery' ||
    vm.discoverySubFilter !== 'all_visitors';

  const handleSelectDiscovery = (
    sub: 'all_visitors' | 'visited_only' | 'chatted_no_lead' | 'google_ads'
  ) => {
    vm.setChatFilter('discovery');
    vm.setDiscoverySubFilter(sub);
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 p-4 sm:p-6 lg:p-8 font-sans">
      <Toaster position="top-right" />

      <div className="max-w-7xl mx-auto space-y-6">
        <LiveStatsHeader
          sseConnected={vm.sseConnected}
          onlineVisitorsCount={vm.onlineVisitorsCount}
          liveAlertsEnabled={vm.liveAlertsEnabled}
          onToggleLiveAlerts={vm.toggleLiveAlerts}
          currentTimeStr={vm.currentPktTimeStr}
          isRefreshing={vm.isRefreshing}
          onRefresh={vm.handleRefresh}
        />

        {historyNotice && (
          <div
            role="status"
            className={`text-xs font-semibold rounded-xl px-3 py-2 border ${
              historyState === 'loading'
                ? 'text-slate-600 bg-white border-slate-200 animate-pulse'
                : 'text-amber-800 bg-amber-50 border-amber-200'
            }`}
          >
            {historyNotice}
          </div>
        )}

        <LiveStatsFilterBar
          dateRangePreset={vm.dateRangePreset}
          setDateRangePreset={vm.setDateRangePreset}
          customDateFilter={vm.customDateFilter}
          setCustomDateFilter={vm.setCustomDateFilter}
          domainFilter={vm.domainFilter}
          setDomainFilter={vm.setDomainFilter}
          countryFilter={vm.countryFilter}
          setCountryFilter={vm.setCountryFilter}
          domainBreakdown={domainBreakdown}
          totalDateFilteredCount={vm.dateOnlyFilteredChats.length}
          totalDomainFilteredCount={vm.domainFilteredChats.length}
          countryBucketStats={countryBucketStats}
          deviceStats={deviceStats}
          hasActiveNonDefaultFilter={hasActiveNonDefaultFilter}
          onResetAllFilters={vm.resetAllFilters}
        />

        <LiveStatsKpiGrid
          visitorStats={vm.visitorStats}
          chatFilter={vm.chatFilter}
          discoverySubFilter={vm.discoverySubFilter}
          onSelectDiscovery={handleSelectDiscovery}
          onSelectEngagedChats={() => vm.setChatFilter('all')}
        />

        <LiveStatsViewTabsBar
          visitorStats={vm.visitorStats}
          chattedNoLeadCount={chattedNoLeadCount}
          chatFilter={vm.chatFilter}
          discoverySubFilter={vm.discoverySubFilter}
          onSelectDiscovery={handleSelectDiscovery}
          onSelectChatFilter={(filter) => vm.setChatFilter(filter)}
          searchQuery={vm.searchQuery}
          onSearchChange={vm.setSearchQuery}
        />

        <LiveStatsBulkBar
          selectedCount={vm.selectedChatIds.size}
          onClearSelection={() => vm.setSelectedChatIds(new Set())}
          onDeleteSelected={() =>
            vm.setDeleteModal({
              open: true,
              mode: 'chats',
              ids: Array.from(vm.selectedChatIds),
              cascade: true,
            })
          }
        />

        <LiveStatsVisitorTable vm={vm} />
      </div>

      <LiveStatsOverlays vm={vm} />
    </div>
  );
}
