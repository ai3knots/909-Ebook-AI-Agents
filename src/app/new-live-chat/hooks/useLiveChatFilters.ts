'use client';

import { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import {
  MainTabType,
  ChatFilterType,
  DiscoverySubFilterType,
  DateRangePresetType,
  CallFilterType,
  ScheduledFilterType,
  LeadFilterType,
} from '../components/types';

export interface LiveChatFilterStateRef {
  domainFilter: string;
  countryFilter: string;
  liveAlertsEnabled: boolean;
}

export function useLiveChatFilters({
  initialDomainFilter = 'all',
  initialChatFilter = 'all',
  initialDateRangePreset = 'all',
  persistStorageKey,
}: {
  initialDomainFilter?: string;
  initialChatFilter?: ChatFilterType;
  initialDateRangePreset?: DateRangePresetType;
  persistStorageKey?: string;
}) {
  const [activeTab, setActiveTab] = useState<MainTabType>('chats');
  const [chatFilter, setChatFilter] = useState<ChatFilterType>(initialChatFilter);
  const [discoverySubFilter, setDiscoverySubFilter] =
    useState<DiscoverySubFilterType>('all_visitors');
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePresetType>(initialDateRangePreset);
  const [customDateFilter, setCustomDateFilter] = useState<string>('');
  const [domainFilter, setDomainFilter] = useState<string>(initialDomainFilter);
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [callFilter, setCallFilter] = useState<CallFilterType>('all');
  const [scheduledFilter, setScheduledFilter] = useState<ScheduledFilterType>('all');
  const [leadFilter, setLeadFilter] = useState<LeadFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveAlertsEnabled, setLiveAlertsEnabled] = useState<boolean>(true);
  const [isFiltersHydrated, setIsFiltersHydrated] = useState<boolean>(false);

  useEffect(() => {
    if (!persistStorageKey || typeof window === 'undefined') {
      setIsFiltersHydrated(true);
      return;
    }
    try {
      const raw = window.localStorage.getItem(persistStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.domainFilter === 'string') setDomainFilter(parsed.domainFilter);
        if (typeof parsed.countryFilter === 'string') setCountryFilter(parsed.countryFilter);
        if (typeof parsed.dateRangePreset === 'string')
          setDateRangePreset(parsed.dateRangePreset as DateRangePresetType);
        if (typeof parsed.customDateFilter === 'string')
          setCustomDateFilter(parsed.customDateFilter);
        if (typeof parsed.chatFilter === 'string')
          setChatFilter(parsed.chatFilter as ChatFilterType);
        if (typeof parsed.discoverySubFilter === 'string')
          setDiscoverySubFilter(parsed.discoverySubFilter as DiscoverySubFilterType);
        if (typeof parsed.liveAlertsEnabled === 'boolean')
          setLiveAlertsEnabled(parsed.liveAlertsEnabled);
      }
    } catch {
      // Ignore corrupt storage
    } finally {
      setIsFiltersHydrated(true);
    }
  }, [persistStorageKey]);

  useEffect(() => {
    if (!persistStorageKey || !isFiltersHydrated || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        persistStorageKey,
        JSON.stringify({
          domainFilter,
          countryFilter,
          dateRangePreset,
          customDateFilter,
          chatFilter,
          discoverySubFilter,
          liveAlertsEnabled,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    persistStorageKey,
    isFiltersHydrated,
    domainFilter,
    countryFilter,
    dateRangePreset,
    customDateFilter,
    chatFilter,
    discoverySubFilter,
    liveAlertsEnabled,
  ]);

  const filterStateRef = useRef<LiveChatFilterStateRef>({
    domainFilter,
    countryFilter,
    liveAlertsEnabled,
  });
  useEffect(() => {
    filterStateRef.current = { domainFilter, countryFilter, liveAlertsEnabled };
  }, [domainFilter, countryFilter, liveAlertsEnabled]);

  const resetAllFilters = () => {
    setDomainFilter(initialDomainFilter);
    setCountryFilter('all');
    setDateRangePreset('all');
    setCustomDateFilter('');
    setChatFilter(initialChatFilter);
    setDiscoverySubFilter('all_visitors');
    setSearchQuery('');
    if (persistStorageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(persistStorageKey);
      } catch {
        // Ignore storage errors
      }
    }
    toast.success('Filters reset to default view');
  };

  const toggleLiveAlerts = async () => {
    const next = !liveAlertsEnabled;
    setLiveAlertsEnabled(next);
    if (
      next &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore permission errors
      }
    }
    toast.success(
      next
        ? '🔔 Real-time visitor arrival notifications enabled!'
        : '🔕 Real-time visitor notifications muted'
    );
  };

  return {
    activeTab,
    setActiveTab,
    chatFilter,
    setChatFilter,
    discoverySubFilter,
    setDiscoverySubFilter,
    dateRangePreset,
    setDateRangePreset,
    customDateFilter,
    setCustomDateFilter,
    domainFilter,
    setDomainFilter,
    countryFilter,
    setCountryFilter,
    callFilter,
    setCallFilter,
    scheduledFilter,
    setScheduledFilter,
    leadFilter,
    setLeadFilter,
    searchQuery,
    setSearchQuery,
    liveAlertsEnabled,
    filterStateRef,
    resetAllFilters,
    toggleLiveAlerts,
  };
}
