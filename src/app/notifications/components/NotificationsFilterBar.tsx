'use client';

import React from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import { SearchInput } from '@/components/ui';
import {
  NOTIFICATION_DATE_PRESETS,
  NOTIFICATION_MODULES,
  type NotificationDatePreset,
  type NotificationModule,
  type NotificationModuleCounts,
  type NotificationReadFilter,
} from '@/lib/notificationMeta';

interface NotificationsFilterBarProps {
  activeModule: NotificationModule;
  onModuleChange: (mod: NotificationModule) => void;
  moduleCounts: NotificationModuleCounts;
  search: string;
  onSearchChange: (val: string) => void;
  datePreset: NotificationDatePreset;
  onDatePresetChange: (preset: NotificationDatePreset) => void;
  dateFrom: string;
  onDateFromChange: (val: string) => void;
  dateTo: string;
  onDateToChange: (val: string) => void;
  readStatus: NotificationReadFilter;
  onReadStatusChange: (val: NotificationReadFilter) => void;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
}

const READ_OPTIONS: Array<{ id: NotificationReadFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'read', label: 'Read' },
];

export default function NotificationsFilterBar({
  activeModule,
  onModuleChange,
  moduleCounts,
  search,
  onSearchChange,
  datePreset,
  onDatePresetChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  readStatus,
  onReadStatusChange,
  hasActiveFilters,
  onClearFilters,
}: NotificationsFilterBarProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3.5">
      {/* Row 1: Module-wise Filter Pills with Counts */}
      <div className="flex flex-wrap items-center gap-1.5">
        {NOTIFICATION_MODULES.map((mod) => {
          const isSelected = activeModule === mod.id;
          const count = moduleCounts[mod.id] ?? 0;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onModuleChange(mod.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer border ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{mod.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                {count.toLocaleString()}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 2: Search + Date Filters + Read Status */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 pt-2 border-t border-slate-100">
        <SearchInput
          value={search}
          onChange={onSearchChange}
          placeholder="Search notifications by title, author, message, or type..."
          ariaLabel="Search notifications"
        />

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Preset Selector */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={datePreset}
              onChange={(e) => onDatePresetChange(e.target.value as NotificationDatePreset)}
              aria-label="Date range filter"
              className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
            >
              {NOTIFICATION_DATE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Date Range Pickers */}
          {datePreset === 'custom' && (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => onDateFromChange(e.target.value)}
                aria-label="From date"
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-amber-400"
              />
              <span className="text-xs font-bold text-slate-400">to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => onDateToChange(e.target.value)}
                aria-label="To date"
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-amber-400"
              />
            </div>
          )}

          {/* Read Status Segmented Pill */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-xl">
            {READ_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onReadStatusChange(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  readStatus === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
