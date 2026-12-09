"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Send, X, Sparkles, ExternalLink, RefreshCw, Clock, ShieldCheck, ShieldAlert, Phone } from "lucide-react";
import {
  sendFollowUpDraftAction,
  dismissFollowUpDraftAction,
  regenerateFollowUpDraftAction,
  triggerScheduledCallNowAction,
} from "@/actions/followUp.actions";
import type { DraftView } from "@/lib/followUp/drafts";

const MAX_CHARS = 1000;
const RECOMMENDED_CHARS = 350;
const MAX_REGENERATIONS = 5;

const ROLE_LABEL: Record<string, string> = { user: "Author", agent: "AI Advisor", admin: "Team" };

const SEEN_LABEL: Record<DraftView["seenStatus"], { text: string; className: string } | null> = {
  seen: { text: "Opened, no reply", className: "bg-sky-50 text-sky-800 border-sky-200" },
  unseen: { text: "Not opened yet", className: "bg-slate-100 text-slate-700 border-slate-200" },
  unknown: null,
};

function formatRemaining(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export default function FollowUpDraftCard({
  draft,
  showContext = true,
  readOnly = false,
}: {
  draft: DraftView;
  showContext?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState(draft.text);
  const [isPending, startTransition] = useTransition();
  // The clock only starts after mount so server- and browser-rendered times never disagree.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const first = setTimeout(() => setNow(Date.now()), 0);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const edited = text.trim() !== draft.text;
  const channel = draft.platform === "instagram" ? "Instagram" : "Messenger";
  const seen = SEEN_LABEL[draft.seenStatus];

  const sendByMs = draft.sendBy ? new Date(draft.sendBy).getTime() : null;
  const remainingMs = now !== null && sendByMs !== null ? sendByMs - now : null;
  const expired = remainingMs !== null && remainingMs <= 0;
  const urgent = remainingMs !== null && remainingMs > 0 && remainingMs <= 30 * 60_000;
  const soon = remainingMs !== null && remainingMs > 0 && remainingMs <= 2 * 60 * 60_000;

  const refreshAll = () => {
    window.dispatchEvent(new Event("followups:changed"));
    router.refresh();
  };

  const send = () => {
    if (!text.trim()) {
      toast.error("The message is empty.");
      return;
    }
    const warning = draft.caution ? `\n\nNote: ${draft.caution}` : "";
    if (!window.confirm(`Send this follow-up to the author on ${channel}? It will be delivered immediately.${warning}`)) return;
    startTransition(async () => {
      const res = await sendFollowUpDraftAction(draft.chatId, text);
      if (res.success) {
        toast.success("Follow-up sent.");
        refreshAll();
      } else {
        toast.error(res.error);
      }
    });
  };

  const callNow = () => {
    if (!draft.leadId) return;
    if (!window.confirm(`Initiate an outbound call to ${draft.leadPhone || "this author"} right now using AI Voice Agent (ElevenLabs)?`)) return;
    startTransition(async () => {
      const res = await triggerScheduledCallNowAction(draft.leadId!);
      if (res.success) {
        toast.success(`Calling ${draft.leadPhone || "author"} with AI Voice Agent!`);
        refreshAll();
      } else {
        toast.error(res.error || "Failed to initiate call");
      }
    });
  };

  const regenerate = () => {
    if (edited && !window.confirm("You have edited this message. Writing a new draft will replace your edits. Continue?")) return;
    startTransition(async () => {
      const res = await regenerateFollowUpDraftAction(draft.chatId);
      if (res.success) {
        toast.success("New draft written.");
        refreshAll();
      } else {
        toast.error(res.error);
      }
    });
  };

  const dismiss = () => {
    if (!window.confirm("Dismiss this draft? No follow-up will be sent for this conversation.")) return;
    startTransition(async () => {
      const res = await dismissFollowUpDraftAction(draft.chatId);
      if (res.success) {
        toast.success("Draft dismissed.");
        refreshAll();
      } else {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-amber-200/80 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-gradient-to-r from-amber-50 via-orange-50/50 to-amber-50 border-b border-amber-100">
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-amber-950">
          <Sparkles className="w-4 h-4 text-amber-600" />
          <span>AI follow-up draft{draft.step === 2 ? " (2nd)" : ""}</span>
          <span className="text-xs font-semibold text-amber-800/80">
            · {channel} · {draft.authorName || `User …${draft.senderPsid.slice(-5)}`}
          </span>
          {seen && (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${seen.className}`}>{seen.text}</span>
          )}
          {draft.leadPhone && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <Phone className="w-3 h-3" /> {draft.leadPhone}
            </span>
          )}
        </div>
        <Link
          href={`/chats/${draft.chatId}`}
          className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-amber-800 transition-colors"
        >
          Open conversation <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="p-5 space-y-4">
        {!readOnly && remainingMs !== null && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
              expired
                ? "border-red-200 bg-red-50 text-red-800"
                : urgent
                ? "border-red-200 bg-red-50 text-red-800"
                : soon
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <Clock className="w-4 h-4" />
            {expired
              ? "The 24-hour messaging window has closed. This can no longer be sent."
              : `Send within ${formatRemaining(remainingMs)} (by ${new Date(sendByMs as number).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}), while the author's 24-hour messaging window is open.`}
          </div>
        )}

        {draft.caution ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-red-900">
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
              <span>Manual Review Only — Fail-safe Auto-Send Blocked</span>
            </div>
            <p>
              <span className="font-semibold">Caution: </span>
              {draft.caution}
            </p>
          </div>
        ) : !readOnly && !expired ? (
          draft.willAutoSend ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <span className="font-extrabold">Fail-Safe Auto-Send: High Confidence. </span>
                <span>If not reviewed, this message will be automatically sent in the final hour window (once only).</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <Clock className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                <span className="font-bold">Manual Review Only:</span> Last-hour fail-safe auto-send is turned off in settings.
              </span>
            </div>
          )
        ) : null}

        {showContext && draft.recentMessages.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 max-h-48 overflow-y-auto">
            {draft.recentMessages.map((m, i) => (
              <p key={i} className="text-xs text-slate-600 leading-relaxed">
                <span className="font-bold text-slate-900">{ROLE_LABEL[m.role] || m.role}:</span> {m.content}
              </p>
            ))}
          </div>
        )}

        <div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={readOnly}
            maxLength={MAX_CHARS}
            rows={3}
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400 read-only:bg-slate-50 leading-relaxed"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-500">
            <span>
              {readOnly
                ? "Hidden dry-run draft. Switch to draft mode to make drafts sendable."
                : edited
                ? "Edited from the AI's wording"
                : "AI-written. Review before sending."}
            </span>
            <span className={text.length > RECOMMENDED_CHARS ? "text-amber-700 font-semibold" : ""}>
              {text.length}/{RECOMMENDED_CHARS} recommended
            </span>
          </div>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={send}
              disabled={isPending || !text.trim() || expired}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-bold hover:bg-amber-700 disabled:opacity-50 transition-colors shadow-sm shadow-amber-500/20"
            >
              <Send className="w-4 h-4" />
              {isPending ? "Working…" : edited ? "Send edited message" : "Approve & send"}
            </button>
            {draft.leadPhone && draft.leadId && (
              <button
                onClick={callNow}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-sm font-bold hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 transition-all shadow-sm shadow-emerald-500/20"
                title={`Call ${draft.leadPhone} with AI Voice Agent`}
              >
                <Phone className="w-3.5 h-3.5" />
                Call Instead
              </button>
            )}
            <button
              onClick={regenerate}
              disabled={isPending || expired || draft.regenerations >= MAX_REGENERATIONS}
              title={
                draft.regenerations >= MAX_REGENERATIONS
                  ? "Regeneration limit reached for this draft"
                  : "Ask the AI to write a different version"
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 text-amber-900 bg-amber-50 text-sm font-bold hover:bg-amber-100 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Regenerate
              {draft.regenerations > 0 && (
                <span className="text-[11px] font-semibold text-amber-700/80">
                  ({draft.regenerations}/{MAX_REGENERATIONS})
                </span>
              )}
            </button>
            <button
              onClick={dismiss}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <X className="w-4 h-4" />
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
