"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, GitBranch } from "lucide-react";
import { Badge } from "@/components/ui";

interface FlowTraceRow {
  at?: string | Date;
  userMessage?: string;
  stage?: string;
  serviceTrack?: string | null;
  intent?: string;
  topicKnown?: boolean;
  hookUnlocked?: boolean;
  unlockReason?: string;
  nextQuestion?: string;
  directive?: string;
}

const formatTime = (at?: string | Date) =>
  at ? new Date(at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";

function TraceRow({ row, turn }: { row: FlowTraceRow; turn: number }) {
  const isSafetyNet = row.unlockReason === "stall_safety_net";
  return (
    <li className="py-2.5 border-b border-slate-100 last:border-0 text-xs space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-black text-slate-500 w-12 shrink-0">Turn {turn}</span>
        <Badge tone="indigo">{(row.stage || "-").replace(/_/g, " ")}</Badge>
        {row.serviceTrack && <Badge tone="neutral">{row.serviceTrack}</Badge>}
        <Badge tone={row.hookUnlocked ? (isSafetyNet ? "warning" : "success") : "neutral"}>
          {row.hookUnlocked ? `Contact ask open: ${(row.unlockReason || "").replace(/_/g, " ")}` : "Contact ask locked"}
        </Badge>
        {row.topicKnown && <Badge tone="info">Topic known</Badge>}
        <span className="ml-auto text-[10px] text-slate-400">{formatTime(row.at)}</span>
      </div>
      <p className="text-slate-600 pl-12">
        <span className="font-semibold text-slate-700">Visitor:</span> {row.userMessage || "-"}
      </p>
      {(row.directive || row.nextQuestion) && (
        <p className="text-slate-500 pl-12">
          <span className="font-semibold">Told Michael:</span> {row.directive || row.nextQuestion}
        </p>
      )}
    </li>
  );
}

/** Collapsible per-turn view of the live chat flow: which stage ran and whether the contact ask was open. */
export default function ChatFlowTracePanel({ trace }: { trace?: FlowTraceRow[] }) {
  const [open, setOpen] = useState(false);
  if (!trace?.length) return null;
  return (
    <div className="border border-slate-200 rounded-2xl bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full p-3.5 flex items-center gap-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50 rounded-2xl"
      >
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        <GitBranch size={15} className="text-amber-600" />
        Flow trace ({trace.length} turn{trace.length === 1 ? "" : "s"})
      </button>
      {open && (
        <ul className="px-4 pb-2 max-h-[360px] overflow-y-auto">
          {trace.map((row, i) => (
            <TraceRow key={`${row.at}-${i}`} row={row} turn={i + 1} />
          ))}
        </ul>
      )}
    </div>
  );
}
