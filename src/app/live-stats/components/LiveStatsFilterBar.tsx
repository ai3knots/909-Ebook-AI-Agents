'use client';

import React from 'react';
import { Calendar, Globe } from 'lucide-react';
import {
  DateRangePresetType,
  DEFAULT_LIVE_STATS_DOMAIN,
} from '../../new-live-chat/components/types';
import {
  CountryBucketStats,
  DeviceStats,
  DomainBreakdownItem,
} from '../helpers/liveStatsMetrics';

const DATE_PRESETS: Array<{ id: DateRangePresetType; label: string }> = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
];

interface LiveStatsFilterBarProps {
  dateRangePreset: DateRangePresetType;
  setDateRangePreset: (preset: DateRangePresetType) => void;
  customDateFilter: string;
  setCustomDateFilter: (val: string) => void;
  domainFilter: string;
  setDomainFilter: (val: string) => void;
  countryFilter: string;
  setCountryFilter: (val: string) => void;
  domainBreakdown: DomainBreakdownItem[];
  totalDateFilteredCount: number;
  totalDomainFilteredCount: number;
  countryBucketStats: CountryBucketStats;
  deviceStats: DeviceStats;
  hasActiveNonDefaultFilter: boolean;
  onResetAllFilters: () => void;
}

export default function LiveStatsFilterBar({
  dateRangePreset,
  setDateRangePreset,
  customDateFilter,
  setCustomDateFilter,
  domainFilter,
  setDomainFilter,
  countryFilter,
  setCountryFilter,
  domainBreakdown,
  totalDateFilteredCount,
  totalDomainFilteredCount,
  countryBucketStats,
  deviceStats,
  hasActiveNonDefaultFilter,
  onResetAllFilters,
}: LiveStatsFilterBarProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-extrabold text-slate-600 uppercase mr-1 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-indigo-600" />
          <span>Filter by Visit Date:</span>
        </span>
        {DATE_PRESETS.map((d) => (
          <button
            type="button"
            key={d.id}
            onClick={() => setDateRangePreset(d.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              dateRangePreset === d.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {d.label}
          </button>
        ))}

        <div className="inline-flex items-center gap-2 ml-1">
          <input
            type="date"
            value={customDateFilter}
            onChange={(e) => {
              setCustomDateFilter(e.target.value);
              setDateRangePreset(e.target.value ? 'custom' : 'all');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border focus:outline-none cursor-pointer ${
              dateRangePreset === 'custom' && customDateFilter
                ? 'bg-indigo-50 border-indigo-400 text-indigo-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
            title="Pick an exact calendar date to verify against Google Ads daily visitor count"
          />
          {dateRangePreset !== 'all' && (
            <button
              type="button"
              onClick={() => {
                setDateRangePreset('all');
                setCustomDateFilter('');
              }}
              className="text-xs font-bold text-rose-600 hover:underline px-1.5 cursor-pointer"
            >
              Reset Date
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[11px] font-extrabold text-slate-500 uppercase flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 text-indigo-600" />
            <span>Domain:</span>
          </span>
          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border focus:outline-none cursor-pointer transition-colors ${
              domainFilter !== 'all'
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
            }`}
          >
            {domainBreakdown.map((d) => (
              <option key={d.domain} value={d.domain} className="bg-white text-slate-800">
                {d.domain} ({d.count} Visitor{d.count === 1 ? '' : 's'} • {d.chatted} Chatted • {d.ratio}%)
              </option>
            ))}
            <option value="all" className="bg-white text-slate-800">
              🌐 All Domains ({totalDateFilteredCount} Visitors)
            </option>
          </select>
        </div>

        <div className="inline-flex items-center gap-1.5">
          <span className="text-[11px] font-extrabold text-slate-500 uppercase flex items-center gap-1">
            <span>🌍 Country:</span>
          </span>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border focus:outline-none cursor-pointer transition-colors ${
              countryFilter !== 'all'
                ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
            }`}
          >
            <option value="all" className="bg-white text-slate-800">
              🌍 All Countries ({totalDomainFilteredCount} Visitors)
            </option>
            <option value="USA" className="bg-white text-slate-800">
              🇺🇸 USA ({countryBucketStats.USA.count} Visitor{countryBucketStats.USA.count === 1 ? '' : 's'} • {countryBucketStats.USA.chatted} Chatted)
            </option>
            <option value="Pakistan" className="bg-white text-slate-800">
              🇵🇰 Pakistan ({countryBucketStats.Pakistan.count} Visitor{countryBucketStats.Pakistan.count === 1 ? '' : 's'} • {countryBucketStats.Pakistan.chatted} Chatted)
            </option>
            <option value="Other" className="bg-white text-slate-800">
              🌐 Other ({countryBucketStats.Other.count} Visitor{countryBucketStats.Other.count === 1 ? '' : 's'} • {countryBucketStats.Other.chatted} Chatted)
            </option>
          </select>
        </div>

        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
          💻 Desktop: <span className="font-black">{deviceStats.desktopCount}</span>
        </span>
        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
          📱 Mobile: <span className="font-black">{deviceStats.mobileCount}</span>
        </span>

        {hasActiveNonDefaultFilter && (
          <button
            type="button"
            onClick={onResetAllFilters}
            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold cursor-pointer transition-colors"
            title={`Reset all filters back to default (${DEFAULT_LIVE_STATS_DOMAIN})`}
          >
            ↺ Reset Filters
          </button>
        )}
      </div>
    </div>
  );
}
