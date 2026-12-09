"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  CheckCircle2,
  PhoneOff,
  AlertTriangle,
  XCircle,
  Clock,
  PhoneCall,
  Copy,
  Check,
  MessageSquare,
  ExternalLink,
  BookOpen,
  PlayCircle,
  Calendar,
  Mail,
} from "lucide-react";
import LeadContextEmailModal from "@/app/leads/[id]/LeadContextEmailModal";
import {
  triggerScheduledCallNowAction,
  type CompletedFollowUpView,
} from "@/actions/followUp.actions";

function formatEstDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleString("en-US", {
      timeZone: "America/New_York",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }) + " EST"
  );
}

function formatDuration(secs?: number): string {
  if (secs === undefined || secs === null || secs <= 0) return "0s";
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function getStatusBadge(status: string, triggerSource?: string) {
  if (status === "completed") {
    const isManual = Boolean(triggerSource?.includes("manual"));
    return {
      label: isManual ? "Completed (Manual Call)" : "Completed",
      pillClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
      borderClass: "border-emerald-200",
      headerBg: "from-emerald-50/90 via-teal-50/50 to-emerald-50/90",
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-700" />,
    };
  }
  if (status === "voicemail") {
    return {
      label: "Voicemail / No Answer",
      pillClass: "bg-amber-100 text-amber-800 border-amber-200",
      borderClass: "border-amber-200",
      headerBg: "from-amber-50/90 via-orange-50/40 to-amber-50/90",
      icon: <PhoneOff className="w-4 h-4 text-amber-700" />,
    };
  }
  if (status === "busy") {
    return {
      label: "Callback Requested",
      pillClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
      borderClass: "border-indigo-200",
      headerBg: "from-indigo-50/90 via-blue-50/40 to-indigo-50/90",
      icon: <Clock className="w-4 h-4 text-indigo-700" />,
    };
  }
  if (status === "failed") {
    return {
      label: "Dial Failed",
      pillClass: "bg-red-100 text-red-800 border-red-200",
      borderClass: "border-red-200",
      headerBg: "from-red-50/90 via-rose-50/40 to-red-50/90",
      icon: <AlertTriangle className="w-4 h-4 text-red-700" />,
    };
  }
  if (status === "skipped") {
    return {
      label: "Skipped / Expired Window",
      pillClass: "bg-orange-100 text-orange-800 border-orange-200",
      borderClass: "border-orange-200",
      headerBg: "from-orange-50/90 via-amber-50/40 to-orange-50/90",
      icon: <AlertTriangle className="w-4 h-4 text-orange-700" />,
    };
  }
  if (status === "cancelled") {
    return {
      label: "Cancelled",
      pillClass: "bg-slate-100 text-slate-700 border-slate-200",
      borderClass: "border-slate-200",
      headerBg: "from-slate-50 via-slate-50 to-slate-100/80",
      icon: <XCircle className="w-4 h-4 text-slate-600" />,
    };
  }
  return {
    label: status || "Executed",
    pillClass: "bg-blue-100 text-blue-800 border-blue-200",
    borderClass: "border-blue-200",
    headerBg: "from-blue-50/80 via-sky-50/40 to-blue-50/80",
    icon: <PhoneCall className="w-4 h-4 text-blue-700" />,
  };
}

export default function CompletedFollowUpCard({ item }: { item: CompletedFollowUpView }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);

  const badge = getStatusBadge(item.status, item.triggerSource);

  const copyPhone = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(item.phoneNumber);
      setCopied(true);
      toast.success("Phone number copied!");
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCallAgain = () => {
    if (!window.confirm(`Initiate a new immediate call to ${item.name} (${item.phoneNumber})?`)) {
      return;
    }
    startTransition(async () => {
      const res = await triggerScheduledCallNowAction(item.leadId);
      if (res.success) {
        toast.success(`Dialing ${item.name} (${item.phoneNumber})!`);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to initiate call");
      }
    });
  };

  return (
    <div className={`bg-white rounded-3xl border ${badge.borderClass} shadow-sm overflow-hidden`}>
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-gradient-to-r ${badge.headerBg} border-b ${badge.borderClass}`}>
        <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold text-slate-900">
          <div className="w-8 h-8 rounded-xl bg-white/90 flex items-center justify-center shrink-0 shadow-xs border border-slate-200/70">
            {badge.icon}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-black text-slate-900">{item.name}</span>
              <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-extrabold border ${badge.pillClass}`}>
                {badge.label}
              </span>
              {item.delayMinutes && item.delayMinutes > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-purple-100 text-purple-800 border border-purple-200">
                  ⏱ {item.delayMinutes}m delay
                </span>
              )}
              {item.platform && (
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white text-slate-700 border border-slate-200">
                  {item.platform === "web" ? "Live Chat" : item.platform}
                </span>
              )}
              {item.emailSent ? (
                <span
                  className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300"
                  title={item.lastEmailSubject || "Email sent to client"}
                >
                  <Mail className="w-3 h-3 text-emerald-700" />
                  Email Sent to Client
                  {item.lastEmailSentAt &&
                    ` (${new Date(item.lastEmailSentAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })})`}
                </span>
              ) : item.emailDraftStatus === "pending_approval" ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                  <Clock className="w-3 h-3 text-amber-700" />
                  Email Draft Ready (Needs Approval)
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600 mt-0.5 flex-wrap">
              <button
                onClick={copyPhone}
                className="inline-flex items-center gap-1 font-mono font-bold hover:text-slate-900"
                title="Copy phone number"
              >
                {item.phoneNumber}
                {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 opacity-60" />}
              </button>
              {item.triggerSource && (
                <span className="text-[11px] text-slate-500">· Source: {item.triggerSource}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-bold">
          {item.chatId && (
            <Link
              href={`/chats/${item.chatId}`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
            </Link>
          )}
          <Link
            href={`/leads/${item.leadId}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            Lead Details
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* What Happened Box */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center justify-between gap-2">
            <span>What Happened</span>
            {item.callOutcome && (
              <span className="text-[11px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                Outcome: {item.callOutcome}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-800 font-medium leading-relaxed">
            {item.outcomeSummary || item.errorReason || "Follow-up call attempt recorded."}
          </p>
          {item.errorReason && item.outcomeSummary && item.errorReason !== item.outcomeSummary && (
            <p className="text-xs text-red-700 font-semibold pt-1">Reason: {item.errorReason}</p>
          )}
        </div>

        {/* Execution Timeline & Metadata */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50/70 rounded-xl p-2.5 border border-slate-100">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Calendar className="w-3 h-3" /> Requested
            </div>
            <div className="font-bold text-slate-800 mt-0.5">
              {item.requestedTimeText || (item.scheduledFor ? formatEstDateTime(item.scheduledFor) : "—")}
            </div>
          </div>

          <div className="bg-slate-50/70 rounded-xl p-2.5 border border-slate-100">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Dialed At
            </div>
            <div className="font-bold text-slate-800 mt-0.5">
              {formatEstDateTime(item.executedAt || item.scheduledFor)}
            </div>
          </div>

          <div className="bg-slate-50/70 rounded-xl p-2.5 border border-slate-100">
            <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Finished At
            </div>
            <div className="font-bold text-slate-800 mt-0.5">
              {formatEstDateTime(item.completedAt)}
            </div>
          </div>

          <div className="bg-slate-50/70 rounded-xl p-2.5 border border-slate-100">
            <div className="text-[10px] font-bold uppercase text-slate-400">Duration</div>
            <div className="font-extrabold text-slate-900 mt-0.5">
              {formatDuration(item.durationSecs)}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-3 text-xs text-slate-500">
            {item.bookTopic && (
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                {item.bookTopic}
              </span>
            )}
            {item.recordingUrl && (
              <a
                href={item.recordingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
              >
                <PlayCircle className="w-3.5 h-3.5" /> Listen Recording
              </a>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEmailModal(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                item.emailDraftStatus === "pending_approval" && !item.emailSent
                  ? "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100"
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              {item.emailDraftStatus === "pending_approval" && !item.emailSent
                ? "Review & Send Email"
                : item.emailSent
                  ? "View / Send Email"
                  : "Generate / Send Email"}
            </button>

            <button
              onClick={handleCallAgain}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              {isPending ? "Dialing..." : "Call Again"}
            </button>
          </div>
        </div>
      </div>

      <LeadContextEmailModal
        leadId={item.leadId}
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}

