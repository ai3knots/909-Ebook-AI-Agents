'use client';

import { useState, useMemo, useEffect } from 'react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import {
  ChatFilterType,
  isVisitorCurrentlyOnline,
  hasVisitorChatted,
  syncAuthoritativeServerTime,
  getAuthoritativeNowMs,
} from '../components/types';
import {
  buildDashboardLookupMaps,
  buildUnifiedCallRows,
  filterChatsByDateRange,
  computeVisitorStats,
  filterChatsAndVisitors,
  filterUnifiedCalls,
  filterLiveChatLeads,
  formatCurrentPktClock,
  buildScheduledCallRows,
  filterScheduledCalls,
} from '../services/liveChatAnalytics.service';
import { useLiveChatFilters } from './useLiveChatFilters';
import type { DateRangePresetType } from '../components/types';
import { useLiveChatStream } from './useLiveChatStream';
import { useLiveChatDrawer } from './useLiveChatDrawer';
import { useLiveChatActions } from './useLiveChatActions';
import { isSessionOnBrandSite } from '@/lib/brands/brandSite';
import type { BrandKey } from '@/lib/brands';

export function useLiveChatDashboard({
  initialChats,
  initialLeads,
  initialCalls,
  initialConfig,
  initialServerNow,
  initialDomainFilter = 'all',
  initialChatFilter = 'all',
  initialDateRangePreset,
  persistStorageKey,
  chattedOnly = false,
  siteBrand,
}: {
  initialChats: any[];
  initialLeads: any[];
  initialCalls: any[];
  initialConfig: NewLiveChatRuntimeConfig;
  initialServerNow?: number;
  initialDomainFilter?: string;
  initialChatFilter?: ChatFilterType;
  initialDateRangePreset?: DateRangePresetType;
  persistStorageKey?: string;
  /** Chat hub: list only sessions where the visitor wrote (or that are linked to a lead). */
  chattedOnly?: boolean;
  /** Workspace brand: only sessions on its own site (live updates included). */
  siteBrand?: BrandKey;
}) {
  const [chats, setChats] = useState<any[]>(initialChats || []);
  const [leads, setLeads] = useState<any[]>(initialLeads || []);
  const [calls, setCalls] = useState<any[]>(initialCalls || []);
  const [runtimeConfig] = useState<NewLiveChatRuntimeConfig>(initialConfig);

  // Live 1-second server-anchored US Eastern Time (EST) ticker
  const [now, setNow] = useState<number>(() => {
    if (initialServerNow) syncAuthoritativeServerTime(initialServerNow);
    return getAuthoritativeNowMs();
  });
  useEffect(() => {
    if (initialServerNow) {
      syncAuthoritativeServerTime(initialServerNow);
      setNow(getAuthoritativeNowMs());
    }
    const timer = setInterval(() => setNow(getAuthoritativeNowMs()), 1000);
    return () => clearInterval(timer);
  }, [initialServerNow]);

  const filters = useLiveChatFilters({
    initialDomainFilter,
    initialChatFilter,
    initialDateRangePreset,
    persistStorageKey,
  });

  // Sessions the lists work on. The chat hub skips visitor-only sessions (they live in Live Stats
  // and Live Visitors), including ones that arrive live over the stream.
  const listChats = useMemo(
    () =>
      chats.filter(
        (c) =>
          (!chattedOnly || c.leadId || hasVisitorChatted(c)) && (!siteBrand || isSessionOnBrandSite(c, siteBrand))
      ),
    [chats, chattedOnly, siteBrand]
  );

  // Lookup Maps & Derived Analytics
  const { leadById, chatsByLeadId, callsByLeadId } = useMemo(
    () => buildDashboardLookupMaps(leads, chats, calls),
    [leads, chats, calls]
  );

  const unifiedCallRows = useMemo(
    () => buildUnifiedCallRows(calls, leads, leadById),
    [calls, leads, leadById]
  );

  const dateOnlyFilteredChats = useMemo(
    () => filterChatsByDateRange(listChats, filters.dateRangePreset, filters.customDateFilter, now, 'all', 'all'),
    [listChats, filters.dateRangePreset, filters.customDateFilter, now]
  );

  const domainFilteredChats = useMemo(
    () =>
      filterChatsByDateRange(
        listChats,
        filters.dateRangePreset,
        filters.customDateFilter,
        now,
        filters.domainFilter,
        'all'
      ),
    [listChats, filters.dateRangePreset, filters.customDateFilter, now, filters.domainFilter]
  );

  const dateFilteredChats = useMemo(
    () =>
      filterChatsByDateRange(
        listChats,
        filters.dateRangePreset,
        filters.customDateFilter,
        now,
        filters.domainFilter,
        filters.countryFilter
      ),
    [
      listChats,
      filters.dateRangePreset,
      filters.customDateFilter,
      now,
      filters.domainFilter,
      filters.countryFilter,
    ]
  );

  const visitorStats = useMemo(() => computeVisitorStats(dateFilteredChats), [dateFilteredChats]);
  const onlineVisitorsCount = useMemo(
    () => dateFilteredChats.filter((c) => isVisitorCurrentlyOnline(c, now)).length,
    [dateFilteredChats, now]
  );

  const filteredChats = useMemo(
    () =>
      filterChatsAndVisitors(
        dateFilteredChats,
        leadById,
        callsByLeadId,
        filters.searchQuery,
        filters.chatFilter,
        filters.discoverySubFilter,
        filters.countryFilter
      ),
    [
      dateFilteredChats,
      leadById,
      callsByLeadId,
      filters.searchQuery,
      filters.chatFilter,
      filters.discoverySubFilter,
      filters.countryFilter,
    ]
  );

  const filteredCalls = useMemo(
    () => filterUnifiedCalls(unifiedCallRows, filters.searchQuery, filters.callFilter),
    [unifiedCallRows, filters.searchQuery, filters.callFilter]
  );

  const filteredLeads = useMemo(
    () => filterLiveChatLeads(leads, callsByLeadId, filters.searchQuery, filters.leadFilter),
    [leads, callsByLeadId, filters.searchQuery, filters.leadFilter]
  );

  const currentPktTimeStr = useMemo(() => formatCurrentPktClock(now), [now]);

  const scheduledCallRows = useMemo(
    () => buildScheduledCallRows(leads, chatsByLeadId),
    [leads, chatsByLeadId]
  );

  const filteredScheduled = useMemo(
    () => filterScheduledCalls(scheduledCallRows, filters.searchQuery, filters.scheduledFilter, now),
    [scheduledCallRows, filters.searchQuery, filters.scheduledFilter, now]
  );

  // Drawer + Stream (note: drawer needs typing state from stream, stream needs drawer setters)
  // Pass drawer setters via a lightweight bridge ref-free pattern: useLiveChatDrawer holds drawer state,
  // and useLiveChatStream receives its setters.
  const [visitorTypingState, setVisitorTypingState] = useState<
    Record<string, { expiresAt: number; previewText?: string }>
  >({});

  const drawer = useLiveChatDrawer({
    persistStorageKey,
    chats,
    setChats,
    leadById,
    chatsByLeadId,
    callsByLeadId,
    visitorTypingBySession: visitorTypingState,
    now,
  });

  const stream = useLiveChatStream({
    setChats,
    setLeads,
    setNow,
    setDrawerView: drawer.setDrawerView,
    setDrawerTarget: drawer.setDrawerTarget,
    filterStateRef: filters.filterStateRef,
  });

  useEffect(() => {
    setVisitorTypingState(stream.visitorTypingBySession);
  }, [stream.visitorTypingBySession]);

  const actions = useLiveChatActions({
    activeTab: filters.activeTab,
    chats,
    setChats,
    setLeads,
    setCalls,
    filteredChats,
    filteredCalls,
    filteredScheduled,
    filteredLeads,
    drawerTarget: drawer.drawerTarget,
    setDrawerTarget: drawer.setDrawerTarget,
  });

  return {
    chats,
    leads,
    calls,
    setChats,
    setLeads,
    setCalls,
    runtimeConfig,
    ...filters,
    now,
    currentPktTimeStr,
    ...actions,
    callTriggeredAlert: stream.callTriggeredAlert,
    setCallTriggeredAlert: stream.setCallTriggeredAlert,
    liveCenterAlert: stream.liveCenterAlert,
    setLiveCenterAlert: stream.setLiveCenterAlert,
    sseConnected: stream.sseConnected,
    ...drawer,
    leadById,
    chatsByLeadId,
    callsByLeadId,
    unifiedCallRows,
    dateOnlyFilteredChats,
    domainFilteredChats,
    dateFilteredChats,
    visitorStats,
    onlineVisitorsCount,
    filteredChats,
    filteredCalls,
    filteredLeads,
    scheduledCallRows,
    filteredScheduled,
  };
}
