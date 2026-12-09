"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { X, Settings2, Sliders, ShieldCheck } from "lucide-react";
import { saveFollowUpSettingsAction } from "@/actions/followUp.actions";

interface Props {
  mode: "dry_run" | "draft" | "auto";
  messengerEnabled: boolean;
  instagramEnabled: boolean;
  circuitOpen: boolean;
  circuitReason?: string;
  /** ISO date when "seen" tracking was switched on, or null when it is off. */
  readReceiptsSince: string | null;
  lastHourAutoSendEnabled?: boolean;
  seenAfterHours?: number;
  unseenAfterHours?: number;
  onClose?: () => void;
}

export default function FollowUpSettingsPanel(props: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [mode, setMode] = useState(props.mode);
  const [messenger, setMessenger] = useState(props.messengerEnabled);
  const [instagram, setInstagram] = useState(props.instagramEnabled);
  const [trackSeen, setTrackSeen] = useState(Boolean(props.readReceiptsSince));
  const [lastHourAutoSend, setLastHourAutoSend] = useState(props.lastHourAutoSendEnabled ?? true);
  const [seenHours, setSeenHours] = useState(props.seenAfterHours ?? 7);
  const [unseenHours, setUnseenHours] = useState(props.unseenAfterHours ?? 4);

  const dirty =
    mode !== props.mode ||
    messenger !== props.messengerEnabled ||
    instagram !== props.instagramEnabled ||
    trackSeen !== Boolean(props.readReceiptsSince) ||
    lastHourAutoSend !== (props.lastHourAutoSendEnabled ?? true) ||
    seenHours !== (props.seenAfterHours ?? 7) ||
    unseenHours !== (props.unseenAfterHours ?? 4);

  const save = () => {
    startTransition(async () => {
      if (mode === "auto") {
        toast.error("Automatic sending is not available.");
        return;
      }
      const res = await saveFollowUpSettingsAction({
        mode,
        messengerEnabled: messenger,
        instagramEnabled: instagram,
        trackSeen,
        lastHourAutoSendEnabled: lastHourAutoSend,
        seenAfterHours: Number(seenHours) || 7,
        unseenAfterHours: Number(unseenHours) || 4,
      });
      if (res.success) {
        toast.success("Follow-up settings saved.");
        if (props.onClose) props.onClose();
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-lg p-6 space-y-5 transition-all">
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Follow-up Automation Settings</h2>
            <p className="text-xs text-slate-500">
              Configure timing triggers, active platforms, and fail-safe automation.
            </p>
          </div>
        </div>
        {props.onClose && (
          <button
            onClick={props.onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
            title="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {props.mode === "auto" && (
        <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Mode is set to &quot;auto&quot; elsewhere (environment or database), but automatic sending is not
          enabled. It currently behaves like dry run. Saving here will switch it.
        </p>
      )}

      <div className="grid sm:grid-cols-2 gap-5">
        <fieldset className="space-y-2 rounded-xl bg-slate-50/70 border border-slate-200/70 p-4">
          <legend className="text-xs font-bold text-slate-900 mb-1">Execution Mode</legend>
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input type="radio" checked={mode === "dry_run"} onChange={() => setMode("dry_run")} className="mt-0.5" />
            <span>
              <b className="text-slate-900">Dry run</b>: AI generates drafts, kept hidden for quality review. Cannot be sent.
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input type="radio" checked={mode === "draft"} onChange={() => setMode("draft")} className="mt-0.5" />
            <span>
              <b className="text-slate-900">Draft for approval (Recommended)</b>: Drafts appear in this center. You review & send.
            </span>
          </label>
        </fieldset>

        <fieldset className="space-y-2.5 rounded-xl bg-slate-50/70 border border-slate-200/70 p-4">
          <legend className="text-xs font-bold text-slate-900 mb-1">Enabled Channels</legend>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={messenger}
              onChange={(e) => setMessenger(e.target.checked)}
              className="rounded"
            />
            <span>Facebook Messenger</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={instagram}
              onChange={(e) => setInstagram(e.target.checked)}
              className="rounded"
            />
            <span>Instagram Direct</span>
          </label>
        </fieldset>
      </div>

      {/* Timing Settings */}
      <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-4 space-y-3">
        <legend className="text-xs font-bold text-slate-900">Timing & Quiet Period Triggers</legend>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Follow up after quiet/completed chat (Hours)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="23"
                value={seenHours}
                onChange={(e) => setSeenHours(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <span className="text-xs text-slate-500">hours of inactivity (default: 7–8 hrs)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Drafts are prepared when an author goes quiet or a chat finishes without a callback.
            </p>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">
              Follow up if unread (Hours)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="23"
                value={unseenHours}
                onChange={(e) => setUnseenHours(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <span className="text-xs text-slate-500">hours unread (default: 4 hrs)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Used when Meta read receipts confirm author hasn&apos;t opened our message.
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200/60">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={trackSeen}
              onChange={(e) => setTrackSeen(e.target.checked)}
              className="mt-0.5 rounded"
            />
            <span>
              <b className="text-slate-900">Track Meta Seen status.</b> Distinguishes between opened (7h trigger) and unopened (4h trigger).
            </span>
          </label>
        </div>
      </div>

      {/* Fail-Safe Auto-Send */}
      <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-4 space-y-2">
        <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={lastHourAutoSend}
            onChange={(e) => setLastHourAutoSend(e.target.checked)}
            className="mt-0.5 rounded"
          />
          <div>
            <span className="font-bold text-slate-900">Final-Hour Window Fail-Safe Auto-Send. </span>
            <span className="text-slate-600">
              If an approved, high-confidence draft has not been reviewed by the team when 1 hour remains of Meta&apos;s 24-hour messaging window, automatically dispatch it once. Drafts with doubts, complaints, or friction flags are NEVER auto-sent.
            </span>
          </div>
        </label>
      </div>

      {props.circuitOpen && (
        <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          Safety stop is active: {props.circuitReason || "unknown reason"}. Drafting is paused.
        </p>
      )}

      <div className="flex items-center justify-end gap-3 pt-2">
        {props.onClose && (
          <button
            onClick={props.onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          onClick={save}
          disabled={!dirty || isPending}
          className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-40 transition-colors shadow-sm"
        >
          {isPending ? "Saving…" : "Save Automation Settings"}
        </button>
      </div>
    </div>
  );
}
