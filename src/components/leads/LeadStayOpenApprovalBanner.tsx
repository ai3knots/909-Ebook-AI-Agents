"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, CheckCircle2, Ban, Loader2 } from "lucide-react";
import {
  approveLeadStayOpenAction,
  updateLeadStandingAction,
} from "@/actions/lead.actions";

interface LeadStayOpenApprovalBannerProps {
  leadId: string;
  failedAttempts: number;
  reason?: string | null;
  topDiagnosisLabel?: string | null;
}

export default function LeadStayOpenApprovalBanner({
  leadId,
  failedAttempts,
  reason,
  topDiagnosisLabel,
}: LeadStayOpenApprovalBannerProps) {
  const router = useRouter();
  const [busyAction, setBusyAction] = useState<"approve" | "dead" | null>(null);
  const [resolved, setResolved] = useState(false);

  if (resolved) return null;

  const handleApproveStayOpen = async () => {
    setBusyAction("approve");
    try {
      const res = await approveLeadStayOpenAction(leadId);
      if (res.success) {
        toast.success("Lead approved to stay Open — retry counter reset.");
        setResolved(true);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to approve lead.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to approve lead.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkDead = async () => {
    setBusyAction("dead");
    try {
      const res = await updateLeadStandingAction(leadId, "dead");
      if (res.success) {
        toast.success("Lead marked Dead — all automated actions stopped.");
        setResolved(true);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to mark lead Dead.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to mark lead Dead.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-300/90 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
          <AlertTriangle size={20} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-900 bg-amber-200/80 px-2.5 py-0.5 rounded-full">
              Approval Required · {failedAttempts} Failed Attempts
            </span>
            {topDiagnosisLabel && (
              <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                {topDiagnosisLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-700 font-semibold mt-1.5 leading-relaxed">
            {reason ||
              `This lead has ${failedAttempts} failed call attempts without connecting. Automated retries are paused until you approve keeping this lead Open or mark it Dead.`}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          onClick={handleApproveStayOpen}
          disabled={busyAction !== null}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
        >
          {busyAction === "approve" ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <CheckCircle2 size={14} />
          )}
          Approve &amp; Keep Open
        </button>
        <button
          type="button"
          onClick={handleMarkDead}
          disabled={busyAction !== null}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
        >
          {busyAction === "dead" ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Ban size={14} />
          )}
          Mark as Dead
        </button>
      </div>
    </div>
  );
}

