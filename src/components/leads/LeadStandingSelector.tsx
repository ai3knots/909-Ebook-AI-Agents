"use client";

import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { updateLeadStandingAction } from "@/actions/lead.actions";
import type { LeadStanding } from "@/models/Lead";

interface LeadStandingSelectorProps {
  leadId: string;
  initialStanding?: string | null;
  size?: "sm" | "md";
  onUpdated?: (nextStanding: LeadStanding) => void;
}

const STANDING_META: Record<
  LeadStanding,
  { label: string; pillClass: string; dotClass: string }
> = {
  open: {
    label: "Open",
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:border-emerald-300",
    dotClass: "bg-emerald-500",
  },
  closed: {
    label: "Closed",
    pillClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80 hover:border-indigo-300",
    dotClass: "bg-indigo-500",
  },
  dead: {
    label: "Dead",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200/80 hover:border-rose-300",
    dotClass: "bg-rose-500",
  },
};

function normalizeStanding(value?: string | null): LeadStanding {
  const lower = String(value || "open").toLowerCase();
  if (lower === "closed" || lower === "dead") return lower;
  return "open";
}

export default function LeadStandingSelector({
  leadId,
  initialStanding,
  size = "sm",
  onUpdated,
}: LeadStandingSelectorProps) {
  const [standing, setStanding] = useState<LeadStanding>(() =>
    normalizeStanding(initialStanding)
  );
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setStanding(normalizeStanding(initialStanding));
  }, [initialStanding]);

  const handleChange = async (next: LeadStanding) => {
    if (next === standing || isUpdating) return;
    const prev = standing;
    setStanding(next);
    setIsUpdating(true);

    try {
      const res = await updateLeadStandingAction(leadId, next);
      if (res.success) {
        toast.success(
          next === "dead"
            ? "Lead marked Dead — automated actions paused"
            : `Lead standing updated to ${STANDING_META[next].label}`
        );
        onUpdated?.(next);
      } else {
        setStanding(prev);
        toast.error(res.error || "Failed to update lead standing");
      }
    } catch (err: any) {
      setStanding(prev);
      toast.error(err?.message || "Failed to update lead standing");
    } finally {
      setIsUpdating(false);
    }
  };

  const meta = STANDING_META[standing];
  const paddingClass = size === "md" ? "pl-6 pr-7 py-1.5 text-xs" : "pl-5 pr-6 py-1 text-[0.72rem]";
  const dotPosClass = size === "md" ? "left-2.5 w-2 h-2" : "left-2 w-1.5 h-1.5";

  return (
    <div className="relative inline-flex items-center">
      <span
        className={`pointer-events-none absolute ${dotPosClass} rounded-full ${meta.dotClass}`}
      />
      <select
        value={standing}
        disabled={isUpdating}
        onChange={(e) => handleChange(e.target.value as LeadStanding)}
        aria-label="Lead standing"
        title={
          standing === "dead"
            ? "Dead — no automated calls or follow-ups will run"
            : `Lead Standing: ${meta.label}`
        }
        className={`appearance-none rounded-full font-extrabold border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500/30 disabled:opacity-60 ${paddingClass} ${meta.pillClass}`}
      >
        <option value="open" className="bg-white text-slate-800 font-semibold">
          Open
        </option>
        <option value="closed" className="bg-white text-slate-800 font-semibold">
          Closed
        </option>
        <option value="dead" className="bg-white text-slate-800 font-semibold">
          Dead
        </option>
      </select>
      {isUpdating ? (
        <Loader2
          size={11}
          className="pointer-events-none absolute right-2 animate-spin text-current"
        />
      ) : (
        <svg
          className="pointer-events-none absolute right-2 w-3 h-3 opacity-70"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      )}
    </div>
  );
}

