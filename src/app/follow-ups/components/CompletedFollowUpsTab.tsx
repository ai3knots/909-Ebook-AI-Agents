"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";
import { EmptyState } from "@/components/ui";
import CompletedFollowUpCard from "@/components/CompletedFollowUpCard";
import type { CompletedFollowUpView } from "@/actions/followUp.actions";

interface CompletedFollowUpsTabProps {
  completedFilter: string;
  onChangeFilter: (filter: string) => void;
  totalCount: number;
  statusCounts: Record<string, number>;
  filteredCompleted: CompletedFollowUpView[];
}

export default function CompletedFollowUpsTab({
  completedFilter,
  onChangeFilter,
  totalCount,
  statusCounts,
  filteredCompleted,
}: CompletedFollowUpsTabProps) {
  const filterButtons = [
    { id: "all", label: `All Outcomes (${totalCount})` },
    { id: "completed", label: `Completed (${statusCounts.completed || 0})` },
    { id: "voicemail", label: `Voicemail (${statusCounts.voicemail || 0})` },
    { id: "failed", label: `Failed (${statusCounts.failed || 0})` },
    { id: "skipped", label: `Skipped / Expired (${statusCounts.skipped || 0})` },
    { id: "cancelled", label: `Cancelled (${statusCounts.cancelled || 0})` },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs flex-wrap">
        {filterButtons.map((f) => (
          <button
            type="button"
            key={f.id}
            onClick={() => onChangeFilter(f.id)}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              completedFilter === f.id
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filteredCompleted.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs">
          <EmptyState
            icon={<CheckCircle2 className="w-6 h-6 text-indigo-600" />}
            title="No completed follow-ups yet"
            description="Once scheduled callbacks execute via Inngest or are dialed manually by your team, their full execution history and call outcomes appear here."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCompleted.map((item) => (
            <CompletedFollowUpCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
