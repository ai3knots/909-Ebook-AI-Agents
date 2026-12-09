'use client';

import React from 'react';
import Link from 'next/link';
import {
  MessageCircle,
  PhoneCall,
  Calendar,
  Users,
  Search,
  X,
  Trash2,
  BarChart3,
} from 'lucide-react';
import {
  MainTabType,
  ChatFilterType,
  CallFilterType,
  ScheduledFilterType,
  LeadFilterType,
  VisitorStats,
  ScheduledCallRow,
} from './types';

interface DashboardFilterBarProps {
  activeTab: MainTabType;
  setActiveTab: (tab: MainTabType) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  visitorStats: VisitorStats;
  unifiedCallRowsCount: number;
  callsCount: number;
  scheduledCallRows: ScheduledCallRow[];
  leadsCount: number;
  dateFilteredChats: any[];
  chatFilter: ChatFilterType;
  setChatFilter: (f: ChatFilterType) => void;
  callFilter: CallFilterType;
  setCallFilter: (f: CallFilterType) => void;
  scheduledFilter: ScheduledFilterType;
  setScheduledFilter: (f: ScheduledFilterType) => void;
  leadFilter: LeadFilterType;
  setLeadFilter: (f: LeadFilterType) => void;
  now: number;
  currentPktTimeStr: string;
  activeSelectionCount: number;
  selectedScheduledCount: number;
  onClearSelection: () => void;
  onBulkCancelScheduled: () => void;
  onOpenBulkDelete: () => void;
  /** False for brands without AI calls: hides the Call and Scheduled tabs and call filters. */
  callTools?: boolean;
}

export default function DashboardFilterBar({
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  visitorStats,
  unifiedCallRowsCount,
  callsCount,
  scheduledCallRows,
  leadsCount,
  dateFilteredChats,
  chatFilter,
  setChatFilter,
  callFilter,
  setCallFilter,
  scheduledFilter,
  setScheduledFilter,
  leadFilter,
  setLeadFilter,
  now,
  currentPktTimeStr,
  activeSelectionCount,
  selectedScheduledCount,
  onClearSelection,
  onBulkCancelScheduled,
  onOpenBulkDelete,
  callTools = true,
}: DashboardFilterBarProps) {
  const scheduledCount = scheduledCallRows.length;

  return (
    <>
      {/* Main 4-Tab Switcher + Search + Single-Line Sub-Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* 4 Tabs: Chat • Call • Scheduled • Lead */}
          <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1 self-start flex-wrap">
            <button
              onClick={() => setActiveTab('chats')}
              className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'chats'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-amber-500" />
              <span>Chat ({visitorStats.engagedChats})</span>
            </button>

            {callTools && (
              <>
            <button
              onClick={() => setActiveTab('calls')}
              className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'calls'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
              <span>Call ({unifiedCallRowsCount})</span>
            </button>

            <button
              onClick={() => setActiveTab('scheduled')}
              className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'scheduled'
                  ? 'bg-white text-purple-900 shadow-xs ring-1 ring-purple-300'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-purple-600" />
              <span>Scheduled ({scheduledCount})</span>
              {scheduledCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-700 animate-pulse">
                  LIVE
                </span>
              )}
            </button>
              </>
            )}

            <button
              onClick={() => setActiveTab('leads')}
              className={`px-4 py-2 rounded-lg text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'leads'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>Lead ({leadsCount})</span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search author, phone, email, topic..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-amber-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Clean Single-Row Sub-Filters per Tab */}
        {activeTab === 'chats' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">Filter:</span>
              {[
                { id: 'all', label: `All Chats (${visitorStats.engagedChats})` },
                { id: 'lead_captured', label: `Lead Captured (${visitorStats.leadsCapturedCount})` },
                ...(callTools ? [{ id: 'call_triggered', label: 'Call Linked / Triggered' }] : []),
                {
                  id: 'takeover',
                  label: `Human Takeover (${dateFilteredChats.filter((c) => c.agentEnabled === false).length})`,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setChatFilter(f.id as ChatFilterType)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    chatFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <Link
              href="/live-stats"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition-colors"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>
                Visitor Discovery & Live Stats ({visitorStats.totalVisitors} Visitors •{' '}
                {visitorStats.visitorToChatRatio}% Ratio) →
              </span>
            </Link>
          </div>
        )}

        {activeTab === 'calls' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">Filter:</span>
            {[
              { id: 'all', label: `All Call Activity (${unifiedCallRowsCount})` },
              { id: 'recorded', label: `Call Logs (${callsCount})` },
              { id: 'scheduled', label: `Scheduled & Retries (${scheduledCount})` },
              { id: 'failed', label: 'Failed / No Answer' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setCallFilter(f.id as CallFilterType)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  callFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'scheduled' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">Filter:</span>
              {[
                { id: 'all', label: `All Scheduled (${scheduledCount})` },
                {
                  id: 'under1h',
                  label: `Due Soon (< 1 hr) (${
                    scheduledCallRows.filter(
                      (r) =>
                        r.targetDate &&
                        r.targetDate.getTime() - now > 0 &&
                        r.targetDate.getTime() - now <= 3600000
                    ).length
                  })`,
                },
                {
                  id: 'today',
                  label: `Today (${
                    scheduledCallRows.filter((r) => {
                      if (!r.targetDate) return false;
                      const d1 = new Intl.DateTimeFormat('en-US', {
                        timeZone: 'America/New_York',
                        year: 'numeric',
                        month: 'numeric',
                        day: 'numeric',
                      }).format(r.targetDate);
                      const d2 = new Intl.DateTimeFormat('en-US', {
                        timeZone: 'America/New_York',
                        year: 'numeric',
                        month: 'numeric',
                        day: 'numeric',
                      }).format(new Date(now));
                      return d1 === d2;
                    }).length
                  })`,
                },
                {
                  id: 'retries',
                  label: `Voicemail Retries (${
                    scheduledCallRows.filter(
                      (r) =>
                        r.status === 'voicemail_retry' ||
                        (r.scheduleToken || '').startsWith('vm_retry')
                    ).length
                  })`,
                },
                {
                  id: 'inngest',
                  label: `Inngest Automated (${
                    scheduledCallRows.filter(
                      (r) =>
                        (r.scheduleToken || '').startsWith('sched_') ||
                        r.status === 'scheduled'
                    ).length
                  })`,
                },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setScheduledFilter(f.id as ScheduledFilterType)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    scheduledFilter === f.id
                      ? 'bg-purple-900 text-white shadow-xs'
                      : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* US Eastern Time Live Indicator */}
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 text-white text-[11px] font-bold shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>🇺🇸 US EST:</span>
              <span className="font-mono text-emerald-300 font-extrabold">{currentPktTimeStr}</span>
            </div>
          </div>
        )}

        {activeTab === 'leads' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">Filter:</span>
              {[
                { id: 'all', label: `All Live Chat Leads (${leadsCount})` },
                { id: 'with_phone', label: 'Phone Captured' },
                { id: 'email_only', label: 'Email Only' },
                { id: 'scheduled', label: 'Callback Scheduled' },
                { id: 'called', label: 'Called' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setLeadFilter(f.id as LeadFilterType)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    leadFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              Showing Website Live Chat Leads Only
            </span>
          </div>
        )}
      </div>

      {/* Bulk Selection Action Bar */}
      {activeSelectionCount > 0 && (
        <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black">
              {activeSelectionCount} Selected
            </span>
            <span className="text-slate-300">
              {activeTab === 'chats'
                ? 'Live chat session(s) ready for bulk action'
                : activeTab === 'calls'
                  ? 'Call log(s) / scheduled callback(s) selected'
                  : activeTab === 'scheduled'
                    ? 'Live scheduled callback(s) selected'
                    : 'Live chat lead(s) selected'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onClearSelection}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer"
            >
              Clear Selection
            </button>

            {activeTab === 'scheduled' && (
              <button
                onClick={onBulkCancelScheduled}
                className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel {selectedScheduledCount} Callback(s)</span>
              </button>
            )}

            <button
              onClick={onOpenBulkDelete}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Selected ({activeSelectionCount})</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
