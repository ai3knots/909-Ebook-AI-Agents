"use client";

import { useRouter } from "next/navigation";
import { PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui";
import { useAsyncAction } from "@/hooks/useAsyncAction";
import { PPC_ORIGIN_META } from "@/lib/ppcOrigin";
import { runSignupRecoveryNowAction } from "@/actions/signupRecovery.actions";
import type { SignupPpcStats } from "@/services/lead/signupRecovery.service";

export type { SignupPpcStats };

function StatTile({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className={`rounded-xl px-3 py-2 border ${className}`}>
      <span className="text-[11px] font-bold">{label}</span>
      <p className="text-lg font-black leading-tight">{value}</p>
    </div>
  );
}

/**
 * Human PPC / Bot PPC split for website sign-ups, plus the recovery sweep for sign-ups that never
 * got a call (runs automatically every 15 minutes; the button runs one batch now).
 */
export default function SignupRecoveryPanel({ stats }: { stats: SignupPpcStats }) {
  const router = useRouter();
  const { execute, isLoading } = useAsyncAction(runSignupRecoveryNowAction, {
    loadingMessage: "Queuing recovery calls...",
    toastId: "signup-recovery",
    successMessage: (res) =>
      "queued" in res
        ? `${res.queued} call(s) queued · ${res.outsideHours} waiting for their local calling hours`
        : "Done",
  });

  const onRecover = async () => {
    await execute([]);
    router.refresh();
  };

  return (
    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex flex-wrap gap-2">
        <StatTile label={PPC_ORIGIN_META.human_ppc.label} value={stats.humanPpc} className={PPC_ORIGIN_META.human_ppc.badgeClass} />
        <StatTile label={PPC_ORIGIN_META.bot_ppc.label} value={stats.botPpc} className={PPC_ORIGIN_META.bot_ppc.badgeClass} />
        <StatTile label="Never called" value={stats.awaitingRecovery} className="text-amber-800 bg-amber-50 border-amber-200/80" />
        <StatTile label="Auto-called" value={stats.autoCalled} className="text-emerald-700 bg-emerald-50 border-emerald-200/80" />
      </div>
      <div className="flex flex-col items-start md:items-end gap-1">
        <Button
          variant="primary"
          size="sm"
          loading={isLoading}
          loadingText="Queuing..."
          onClick={onRecover}
          disabled={stats.awaitingRecovery === 0}
        >
          <span className="inline-flex items-center gap-1.5">
            <PhoneOutgoing size={14} /> Recover now
          </span>
        </Button>
        <span className="text-[11px] text-slate-500">
          Calls never-called sign-ups (last 30 days, 8 AM–8 PM their time). Runs every 15 min.
        </span>
      </div>
    </div>
  );
}
