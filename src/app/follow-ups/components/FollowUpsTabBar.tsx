"use client";

import React from "react";
import { CheckCircle2, MessageSquareReply, PhoneCall } from "lucide-react";
import { SearchInput } from "@/components/ui";
import type { FollowUpMainTab } from "../helpers/followUpFilters";

interface FollowUpsTabBarProps {
  activeTab: FollowUpMainTab;
  onSelectTab: (tab: FollowUpMainTab) => void;
  actionableDraftsCount: number;
  scheduledCallsCount: number;
  overdueCallsCount: number;
  completedCount: number;
  searchQuery: string;
  onSearchChange: (val: string) => void;
}

export default function FollowUpsTabBar({
  activeTab,
  onSelectTab,
  actionableDraftsCount,
  scheduledCallsCount,
  overdueCallsCount,
  completedCount,
  searchQuery,
  onSearchChange,
}: FollowUpsTabBarProps) {
  const placeholder =
    activeTab === "chat"
      ? "Search drafts or authors…"
      : activeTab === "completed"
        ? "Search outcome, name, phone…"
        : "Search calls, name, phone…";

  return (
    <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-200 pb-2">
      <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => onSelectTab("chat")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            activeTab === "chat"
              ? "bg-white text-slate-900 shadow-sm shadow-slate-900/5"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageSquareReply className="w-4 h-4 text-amber-600" />
          <span>💬 Chat Follow-ups</span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "chat" ? "bg-amber-100 text-amber-900" : "bg-slate-200 text-slate-700"
            }`}
          >
            {actionableDraftsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("call")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            activeTab === "call"
              ? "bg-white text-slate-900 shadow-sm shadow-slate-900/5"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <PhoneCall className="w-4 h-4 text-emerald-600" />
          <span>📞 Call Follow-ups</span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "call"
                ? overdueCallsCount > 0
                  ? "bg-red-100 text-red-800"
                  : "bg-emerald-100 text-emerald-900"
                : "bg-slate-200 text-slate-700"
            }`}
          >
            {scheduledCallsCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("completed")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
            activeTab === "completed"
              ? "bg-white text-slate-900 shadow-sm shadow-slate-900/5"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-indigo-600" />
          <span>✅ Completed Follow-ups</span>
          <span
            className={`text-xs px-2 py-0.5 rounded-full font-bold ${
              activeTab === "completed"
                ? "bg-indigo-100 text-indigo-900"
                : "bg-slate-200 text-slate-700"
            }`}
          >
            {completedCount}
          </span>
        </button>
      </div>

      <SearchInput
        value={searchQuery}
        onChange={onSearchChange}
        placeholder={placeholder}
        ariaLabel="Search follow-ups"
        className="min-w-[240px] flex-1 sm:flex-none sm:w-64"
      />
    </div>
  );
}
