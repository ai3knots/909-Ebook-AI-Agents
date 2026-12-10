"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  Mail,
  Sparkles,
  CheckCircle2,
  Clock,
  Calendar,
  ShieldCheck,
  Zap,
  Send,
  Loader2,
  Edit3,
  PhoneOff,
} from "lucide-react";
import LeadContextEmailModal from "./LeadContextEmailModal";
import {
  sendLeadContextEmailAction,
  updateEmailApprovalSettingAction,
} from "@/actions/followUpEmail.actions";
import { formatCallbackDisplay } from "@/lib/callScheduleHelper";

interface LeadEmailOutreachCardProps {
  lead: any;
  initialApprovalRequired: boolean;
}

export default function LeadEmailOutreachCard({
  lead,
  initialApprovalRequired,
}: LeadEmailOutreachCardProps) {
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [approvalRequired, setApprovalRequired] = useState(initialApprovalRequired);
  const [togglingApproval, setTogglingApproval] = useState(false);
  const [quickSending, setQuickSending] = useState(false);

  const isCallScheduled = Boolean(
    (lead?.preferredCallbackTime && String(lead.preferredCallbackTime).trim() !== "") ||
      lead?.callStatus === "scheduled" ||
      ["scheduled", "callback_requested"].includes(String(lead?.followUpStatus || "").toLowerCase())
  );

  const scheduledDisplay = lead?.preferredCallbackTime
    ? formatCallbackDisplay({
        preferredCallbackTime: lead.preferredCallbackTime,
        preferredTimezone: lead.preferredTimezone,
        context: lead.context,
        phoneNumber: lead.phoneNumber,
        updatedAt: lead.updatedAt,
        callDelayMinutes: lead.callDelayMinutes,
      }).combinedText
    : null;

  const emailHistoryCount = Array.isArray(lead?.emailHistory) ? lead.emailHistory.length : 0;
  const isCallFailed =
    String(lead?.callStatus || "").toLowerCase() === "failed" ||
    String(lead?.lastCallOutcome || "").toLowerCase() === "failed" ||
    String(lead?.lastCallOutcome || "").toLowerCase() === "dial_failed";
  const hasSentEmail = Boolean(lead?.lastEmailSentAt || emailHistoryCount > 0);
  const pendingDraft =
    lead?.emailDraft?.status === "pending_approval" && lead?.emailDraft?.subject && lead?.emailDraft?.body
      ? lead.emailDraft
      : null;

  const latestSent = emailHistoryCount > 0 ? lead.emailHistory[0] : null;
  const lastSentAtStr = lead?.lastEmailSentAt
    ? new Date(lead.lastEmailSentAt).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  const handleToggleApproval = async () => {
    const nextVal = !approvalRequired;
    setTogglingApproval(true);
    try {
      const res = await updateEmailApprovalSettingAction(nextVal);
      if (res.success) {
        setApprovalRequired(Boolean(res.emailHumanApprovalRequired));
        toast.success(
          res.emailHumanApprovalRequired
            ? "Email Human Approval ON — drafts await approval"
            : "Email Human Approval OFF — Michael sends directly"
        );
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update setting");
      }
    } finally {
      setTogglingApproval(false);
    }
  };

  const handleApproveAndSendDraft = async () => {
    if (!pendingDraft) return;
    const recipient = (pendingDraft.recipientEmail || lead?.email || "").trim();
    if (!recipient || !recipient.includes("@")) {
      setIsModalOpen(true);
      toast.error("Please confirm recipient email before sending.");
      return;
    }
    setQuickSending(true);
    try {
      const res = await sendLeadContextEmailAction({
        leadId: lead._id,
        to: recipient,
        recipientName: pendingDraft.recipientName || `${lead.firstName || ""} ${lead.lastName || ""}`.trim(),
        subject: pendingDraft.subject,
        body: pendingDraft.body,
        advisorEmail: pendingDraft.advisorEmail,
        cc: pendingDraft.ccEmail,
        scenario: pendingDraft.scenario,
        callScheduledState: pendingDraft.callScheduledState,
        scheduledTimeText: pendingDraft.scheduledTimeText,
        sentBy: "human_approved",
      });
      if (res.success) {
        toast.success(`Email sent to ${recipient}!`);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to send email");
      }
    } finally {
      setQuickSending(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
      {/* Header + CRM Human Approval Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-slate-700">
          <Mail size={14} className="text-amber-600" />
          <span>Context Email &amp; Outreach</span>
        </div>

        <button
          type="button"
          onClick={handleToggleApproval}
          disabled={togglingApproval}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-colors cursor-pointer ${
            approvalRequired
              ? "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100"
              : "bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200"
          }`}
          title="Switch between Human Approval Required (ON) and Direct Michael Auto-Send (OFF)"
        >
          {approvalRequired ? <ShieldCheck size={12} /> : <Zap size={12} />}
          <span>{approvalRequired ? "Approval: ON" : "Approval: OFF"}</span>
        </button>
      </div>

      {/* Call Schedule Indicator */}
      <div className="flex flex-wrap items-center gap-1.5">
        {isCallScheduled ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Calendar size={12} />
            Call Scheduled{scheduledDisplay ? `: ${scheduledDisplay}` : ""}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <Clock size={12} />
            Call Not Scheduled
          </span>
        )}
        {isCallFailed && (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200"
            title={lead?.callErrorReason || "Last call attempt failed or was declined"}
          >
            <PhoneOff size={12} />
            Last Call Failed / Declined
          </span>
        )}
      </div>

      {/* Sent Email Status Banner */}
      {hasSentEmail && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-900">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              Email Sent to Client {emailHistoryCount > 1 ? `(${emailHistoryCount})` : ""}
            </span>
            {lastSentAtStr && (
              <span className="text-[11px] font-semibold text-emerald-700">{lastSentAtStr}</span>
            )}
          </div>
          {(lead?.lastEmailSubject || latestSent?.subject) && (
            <p className="text-[11px] text-emerald-800 font-medium truncate">
              Subject: {lead?.lastEmailSubject || latestSent?.subject}
            </p>
          )}
          {latestSent?.sentBy && (
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              {latestSent.sentBy === "alex_auto"
                ? "Auto-Sent by Michael"
                : latestSent.sentBy === "manual_general"
                  ? "Manual General Dispatch"
                  : "Human Approved & Sent"}
            </p>
          )}
        </div>
      )}

      {/* Pending Human Approval Draft Preview */}
      {pendingDraft && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300/80 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-amber-900 flex items-center gap-1">
              <Clock size={13} className="text-amber-600" />
              Draft Ready — Needs Approval
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-800">
              {pendingDraft.callScheduledState === "scheduled" ? "Call Scheduled" : "Call Not Scheduled"}
            </span>
          </div>
          <p className="text-[11px] font-bold text-slate-900 truncate">
            {pendingDraft.subject}
          </p>
          <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
            {pendingDraft.body}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleApproveAndSendDraft}
              disabled={quickSending}
              className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {quickSending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
              Approve &amp; Send
            </button>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="py-1.5 px-3 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Edit3 size={12} />
              Review / Edit
            </button>
          </div>
        </div>
      )}

      {/* Primary Action Button */}
      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-amber-50 border border-amber-300 text-slate-900 text-xs font-extrabold flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer"
      >
        <Sparkles size={14} className="text-amber-600" />
        <span>Generate &amp; Send Context Email</span>
      </button>

      <LeadContextEmailModal
        leadId={lead._id}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
}

