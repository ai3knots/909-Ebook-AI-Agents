"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { EmptyState } from "@/components/ui";
import FollowUpDraftCard from "@/components/FollowUpDraftCard";
import type { BlockedChatView, DraftView } from "@/lib/followUp/drafts";
import type { ChatFollowUpSubFilter } from "../helpers/followUpFilters";

interface ChatFollowUpsTabProps {
  chatFilter: ChatFollowUpSubFilter;
  onChangeFilter: (filter: ChatFollowUpSubFilter) => void;
  totalActionableCount: number;
  totalDryRunCount: number;
  filteredActionable: DraftView[];
  filteredDryRun: DraftView[];
  blockedChats: BlockedChatView[];
}

export default function ChatFollowUpsTab({
  chatFilter,
  onChangeFilter,
  totalActionableCount,
  totalDryRunCount,
  filteredActionable,
  filteredDryRun,
  blockedChats,
}: ChatFollowUpsTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs flex-wrap">
        <button
          type="button"
          onClick={() => onChangeFilter("actionable")}
          className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
            chatFilter === "actionable"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          }`}
        >
          Waiting for Approval ({totalActionableCount})
        </button>

        {totalDryRunCount > 0 && (
          <button
            type="button"
            onClick={() => onChangeFilter("dryRun")}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              chatFilter === "dryRun"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Dry Run ({totalDryRunCount})
          </button>
        )}

        {blockedChats.length > 0 && (
          <button
            type="button"
            onClick={() => onChangeFilter("blocked")}
            className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
              chatFilter === "blocked"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            Opted Out / Blocked ({blockedChats.length})
          </button>
        )}
      </div>

      {chatFilter === "actionable" && (
        <div className="space-y-4">
          {filteredActionable.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs">
              <EmptyState
                icon={<CheckCircle2 className="w-6 h-6 text-amber-600" />}
                title="All caught up on chat follow-ups!"
                description="No conversations are currently due. A draft is automatically prepared whenever an author conversation goes quiet for 7+ hours (or 4h if unopened) inside Meta's 24-hour messaging window."
              />
            </div>
          ) : (
            filteredActionable.map((draft) => (
              <FollowUpDraftCard key={`${draft.chatId}-${draft.generatedAt}`} draft={draft} />
            ))
          )}
        </div>
      )}

      {chatFilter === "dryRun" && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            These drafts were generated in dry-run mode for quality verification and cannot be sent directly.
          </p>
          {filteredDryRun.map((draft) => (
            <FollowUpDraftCard key={`${draft.chatId}-${draft.generatedAt}`} draft={draft} readOnly />
          ))}
        </div>
      )}

      {chatFilter === "blocked" && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="border-b border-slate-100 pb-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              Blocked Authors (Explicit Opt-out)
            </h3>
            <p className="text-xs text-slate-500">
              These authors asked not to be contacted or reported an accidental click. The AI advisor will never draft follow-ups for them.
            </p>
          </div>
          <ul className="divide-y divide-slate-100">
            {blockedChats.map((b) => (
              <li
                key={b.chatId}
                className="flex items-center justify-between py-2.5 text-xs text-slate-700"
              >
                <span className="font-semibold">
                  {b.platform === "instagram" ? "📸 Instagram" : "💬 Messenger"} · User …{b.senderPsid.slice(-5)}
                </span>
                <Link
                  href={`/chats/${b.chatId}`}
                  className="font-bold text-amber-700 hover:underline flex items-center gap-1"
                >
                  Open chat <ArrowRight className="w-3 h-3" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
