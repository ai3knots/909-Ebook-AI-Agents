"use client";

import React from "react";
import Link from "next/link";
import { ExternalLink, PhoneCall } from "lucide-react";
import { EmptyState } from "@/components/ui";
import ScheduledCallCard from "@/components/ScheduledCallCard";
import type { ScheduledCallView } from "@/actions/followUp.actions";
import type { CallFollowUpSubFilter } from "../helpers/followUpFilters";

interface CallFollowUpsTabProps {
  callFilter: CallFollowUpSubFilter;
  onChangeFilter: (filter: CallFollowUpSubFilter) => void;
  totalScheduledCount: number;
  overdueCallsCount: number;
  filteredCalls: ScheduledCallView[];
}

export default function CallFollowUpsTab({
  callFilter,
  onChangeFilter,
  totalScheduledCount,
  overdueCallsCount,
  filteredCalls,
}: CallFollowUpsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs flex-wrap">
        <button
          type="button"
          onClick={() => onChangeFilter("all")}
          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
            callFilter === "all"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          All Scheduled ({totalScheduledCount})
        </button>

        {overdueCallsCount > 0 && (
          <button
            type="button"
            onClick={() => onChangeFilter("due")}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              callFilter === "due"
                ? "bg-red-600 text-white"
                : "bg-red-50 border border-red-200 text-red-700 hover:bg-red-100"
            }`}
          >
            Due / Overdue ({overdueCallsCount})
          </button>
        )}

        <button
          type="button"
          onClick={() => onChangeFilter("upcoming")}
          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
            callFilter === "upcoming"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          Upcoming ({totalScheduledCount - overdueCallsCount})
        </button>
      </div>

      {filteredCalls.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs">
          <EmptyState
            icon={<PhoneCall className="w-6 h-6 text-emerald-600" />}
            title="No scheduled phone follow-ups"
            description="When an author requests a phone callback or the AI advisor schedules a callback during chat, it will show up here ready for one-click calling."
            action={
              <Link
                href="/leads"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
              >
                View CRM Leads <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCalls.map((call) => (
            <ScheduledCallCard key={call.leadId} call={call} />
          ))}
        </div>
      )}
    </div>
  );
}
