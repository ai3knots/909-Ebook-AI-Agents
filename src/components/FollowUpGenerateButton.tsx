"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Sparkles, Loader2, Info } from "lucide-react";
import { generateFollowUpDraftAction } from "@/actions/followUp.actions";
import FollowUpWindowBadge from "@/components/FollowUpWindowBadge";

/**
 * Shown on a chat that has no draft yet. Generating only WRITES a draft; the team still reviews,
 * edits and sends it from the card that appears.
 */
export default function FollowUpGenerateButton({
  chatId,
  platform,
  messages,
  canGenerate,
  blockedReason,
}: {
  chatId: string;
  platform: string;
  messages: Array<{ role?: string; timestamp?: string | null }>;
  canGenerate: boolean;
  blockedReason: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    setError(null);
    startTransition(async () => {
      const result = await generateFollowUpDraftAction(chatId);
      if (result.success) {
        toast.success("Follow-up drafted. Review it below before sending.");
        router.refresh();
      } else {
        setError(result.error);
        toast.error(result.error);
      }
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-bold text-slate-800">Follow-up</span>
          <FollowUpWindowBadge platform={platform} messages={messages} />
        </div>
        {canGenerate ? (
          <p className="text-xs text-slate-500">
            Write a follow-up message for this chat. Nothing is sent until you review and send it.
          </p>
        ) : (
          <p className="text-xs text-slate-500 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 mt-px shrink-0 text-slate-400" />
            <span>{blockedReason || "A follow-up is not available for this chat."}</span>
          </p>
        )}
        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
      </div>

      {canGenerate && (
        <button
          type="button"
          onClick={generate}
          disabled={isPending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60 transition-colors shrink-0"
        >
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {isPending ? "Writing…" : "Generate follow-up"}
        </button>
      )}
    </div>
  );
}
