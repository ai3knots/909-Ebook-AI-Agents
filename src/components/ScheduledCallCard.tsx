"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  Phone,
  PhoneCall,
  Calendar,
  Clock,
  MessageSquare,
  ExternalLink,
  X,
  BookOpen,
  FileText,
  Check,
  AlertCircle,
  Copy,
  ChevronDown,
  ChevronUp,
  Sparkles,
  User,
  Mail,
  CheckCircle2,
} from "lucide-react";
import LeadContextEmailModal from "@/app/leads/[id]/LeadContextEmailModal";
import {
  triggerScheduledCallNowAction,
  rescheduleCallAction,
  cancelScheduledCallAction,
  type ScheduledCallView,
} from "@/actions/followUp.actions";
import {
  parseTargetDate,
  formatUsEasternTime,
  formatAuthorLocalTime,
  formatPakistanTime,
  formatDateInTimezone,
  resolveClientTimezoneInfo,
  getLiveCountdownInfo,
  parseLeadContext,
  RESCHEDULE_TIMEZONE_OPTIONS,
  zonedLocalDateTimeToUtcIso,
} from "@/lib/callScheduleHelper";

export default function ScheduledCallCard({ call }: { call: ScheduledCallView }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showReschedule, setShowReschedule] = useState(false);
  const [newTime, setNewTime] = useState("");
  const [rescheduleTimezone, setRescheduleTimezone] = useState<string>("EST");
  const [newNotes, setNewNotes] = useState(call.followUpNotes || "");
  const [copied, setCopied] = useState(false);
  const [isTranscriptOpen, setIsTranscriptOpen] = useState(false);
  const [isContextExpanded, setIsContextExpanded] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);

  // Live 1-second interval ticker for exact live countdown
  const [nowMs, setNowMs] = useState<number>(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const targetDate = parseTargetDate(call.preferredCallbackTime, call.updatedAt, call.callDelayMinutes, call.phoneNumber);
  const estFormatted = formatUsEasternTime(targetDate);
  const clientTzInfo = resolveClientTimezoneInfo(
    call.preferredTimezone,
    call.context,
    call.preferredCallbackTime,
    call.phoneNumber
  );
  const authorFormatted = formatAuthorLocalTime(
    targetDate,
    call.phoneNumber,
    call.preferredTimezone,
    call.context
  );
  const countdown = getLiveCountdownInfo(targetDate, nowMs, call.preferredCallbackTime);

  const parsedContext = parseLeadContext(call.followUpNotes || call.context);

  const refreshAll = () => {
    window.dispatchEvent(new Event("followups:changed"));
    router.refresh();
  };

  const copyPhone = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(call.phoneNumber);
      setCopied(true);
      toast.success("Phone number copied!");
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const advisorLabel = call.platform === "web" || !call.platform ? "Alex" : "Emma";
  const isManualRedialRecommended = call.followUpStatus === "manual_redial_recommended";
  const isManualReviewRequired = call.followUpStatus === "manual_review_required";
  const isAwaitingClientCallback = call.followUpStatus === "awaiting_client_callback";

  const handleCallNow = () => {
    if (
      !window.confirm(
        `Approve & initiate an immediate phone call to ${call.name} (${call.phoneNumber}) with AI Advisor ${advisorLabel} via ElevenLabs?`
      )
    ) {
      return;
    }

    startTransition(async () => {
      const res = await triggerScheduledCallNowAction(call.leadId);
      if (res.success) {
        toast.success(`Dialing ${call.name} (${call.phoneNumber}) with ${advisorLabel}!`);
        refreshAll();
      } else {
        toast.error(res.error || "Failed to initiate call");
      }
    });
  };

  const handleReschedule = () => {
    if (!newTime.trim()) {
      toast.error("Please pick a new callback date/time.");
      return;
    }

    startTransition(async () => {
      const res = await rescheduleCallAction(call.leadId, newTime, newNotes, rescheduleTimezone);
      if (res.success) {
        toast.success(`Callback rescheduled (${rescheduleTimezone}).`);
        setShowReschedule(false);
        refreshAll();
      } else {
        toast.error(res.error || "Failed to reschedule");
      }
    });
  };

  const previewUtcIso = newTime ? zonedLocalDateTimeToUtcIso(newTime, rescheduleTimezone) : null;
  const previewDate = previewUtcIso ? new Date(previewUtcIso) : null;

  const handleCancel = () => {
    if (!window.confirm(`Cancel the scheduled callback for ${call.name}?`)) return;

    startTransition(async () => {
      const res = await cancelScheduledCallAction(call.leadId, "Cancelled by team on follow-ups dashboard");
      if (res.success) {
        toast.success("Scheduled call cancelled.");
        refreshAll();
      } else {
        toast.error(res.error || "Failed to cancel call");
      }
    });
  };

  return (
    <div className="bg-white rounded-3xl border border-emerald-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-emerald-50/90 border-b border-emerald-100">
        <div className="flex flex-wrap items-center gap-2.5 text-sm font-bold text-emerald-950">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
            <PhoneCall className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-black text-slate-900">{call.name}</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-white text-emerald-800 border border-emerald-200">
                {call.platform === "web" ? "Live Chat" : "SMM"}
              </span>
              {call.emailSent ? (
                <span
                  className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300"
                  title={call.lastEmailSubject || "Follow-up email sent to client"}
                >
                  <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                  Email Sent to Client
                  {call.lastEmailSentAt &&
                    ` (${new Date(call.lastEmailSentAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    })})`}
                </span>
              ) : call.emailDraftStatus === "pending_approval" ? (
                <span className="inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full font-extrabold bg-amber-100 text-amber-900 border border-amber-300">
                  <Clock className="w-3 h-3 text-amber-700" />
                  Email Draft Ready (Needs Approval)
                </span>
              ) : null}
            </div>
          </div>

          <button
            onClick={copyPhone}
            className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-slate-800 bg-white hover:bg-slate-50 px-3 py-1 rounded-xl border border-slate-200 shadow-2xs transition-colors"
            title="Click to copy phone number"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            {call.phoneNumber}
          </button>
        </div>

        <div className="flex items-center gap-3">
          {call.chatId && (
            <Link
              href={`/chats/${call.chatId}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 hover:text-sky-900 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat conversation
            </Link>
          )}
          <Link
            href={`/leads/${call.leadId}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-emerald-800 transition-colors"
          >
            Lead details <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Precision Schedule Banner: Pakistan Time (PKT) & Live Countdown */}
        <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/70 via-slate-50 to-emerald-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {isManualRedialRecommended || isManualReviewRequired || countdown.isOverdue ? (
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              ) : (
                <Clock className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
              <div>
                <span className="text-xs font-bold text-slate-700 block">
                  {isManualRedialRecommended
                    ? "Dropped Call (Human Approval Required)"
                    : isAwaitingClientCallback
                    ? "Awaiting Inbound Client Callback"
                    : isManualReviewRequired
                    ? "Client Hung Up (Review Required)"
                    : "Scheduled Outbound Callback"}
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  Status: <span className="font-bold text-slate-800 uppercase">{call.followUpStatus || call.callStatus}</span>
                </span>
              </div>
            </div>

            {/* Countdown Badge */}
            <div className={`px-3.5 py-1.5 rounded-full text-xs border shadow-2xs flex items-center gap-1.5 ${countdown.badgeClass}`}>
              <span>{countdown.text}</span>
            </div>
          </div>

          {/* Exact Times Grid: US EST + Client Preferred Time (when different from EST) */}
          <div className="grid sm:grid-cols-2 gap-2 pt-2 border-t border-emerald-100">
            <div className="bg-white/90 rounded-xl border border-emerald-200/70 px-3.5 py-2 flex items-center gap-2.5">
              <span className="text-lg">🇺🇸</span>
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 block">
                  US Eastern Time (EST)
                </span>
                <span className="text-xs font-mono font-bold text-slate-900 block">
                  {estFormatted}
                </span>
              </div>
            </div>

            {clientTzInfo.isDifferentFromEst && (
              <div className="bg-amber-50/90 rounded-xl border border-amber-200 px-3.5 py-2 flex items-center gap-2.5">
                <span className="text-lg">🕒</span>
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 block">
                    Client Preferred Time ({clientTzInfo.abbrev})
                  </span>
                  <span className="text-xs font-mono font-bold text-amber-950 block">
                    {authorFormatted || "Timezone pending phone lookup"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Lead Details & Structured Objective */}
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          {/* Book Details */}
          {(call.bookTopic || call.writingStage) && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex items-start gap-2.5">
              <BookOpen className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900">Book Project</p>
                <p className="text-slate-700 mt-1 leading-relaxed">
                  {call.bookTopic || "Topic not specified"}
                  {call.writingStage ? ` (${call.writingStage})` : ""}
                </p>
              </div>
            </div>
          )}

          {/* Notes & Context with 7-Line Clamp */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex items-start gap-2.5">
            <FileText className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-slate-900">Notes & Context</p>
                {parsedContext.requirements && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                    Author Situation
                  </span>
                )}
              </div>

              {parsedContext.requirements && (
                <div className="p-2 rounded-xl bg-amber-50/80 border border-amber-200/70 text-amber-950 font-medium text-[11px] leading-relaxed">
                  <span className="font-bold">Author Situation:</span> {parsedContext.requirements}
                </div>
              )}

              {/* 7-Line Clamped Context */}
              <div className="relative">
                <div
                  className={`text-slate-700 leading-relaxed whitespace-pre-wrap ${
                    !isContextExpanded ? "line-clamp-[7]" : ""
                  }`}
                >
                  {call.followUpNotes || call.context || parsedContext.objective}
                </div>
                {!isContextExpanded && (call.followUpNotes || call.context || "").length > 200 && (
                  <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-slate-50 to-transparent pointer-events-none" />
                )}
              </div>

              {/* Read more / Show less Toggle Button */}
              {((call.followUpNotes || call.context || "").length > 200 ||
                (call.followUpNotes || call.context || "").split("\n").length > 5) && (
                <button
                  type="button"
                  onClick={() => setIsContextExpanded(!isContextExpanded)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 hover:text-amber-900 bg-amber-100/70 hover:bg-amber-100 px-3 py-1 rounded-lg border border-amber-200 transition-colors"
                >
                  {isContextExpanded ? (
                    <>
                      Show less <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      Read more <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Full Chat Conversation Accordion */}
        {parsedContext.transcriptTurns.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsTranscriptOpen(!isTranscriptOpen)}
              className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-indigo-600" />
                <span>💬 Full Live Chat Conversation ({parsedContext.transcriptTurns.length} turns)</span>
              </div>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isTranscriptOpen ? "rotate-180 text-indigo-600" : ""}`} />
            </button>

            {isTranscriptOpen && (
              <div className="p-4 pt-2 border-t border-slate-200 bg-white max-h-72 overflow-y-auto space-y-2 text-xs">
                {parsedContext.transcriptTurns.map((turn, tIdx) => {
                  const isAgent = /Advisor/i.test(turn.speaker);
                  return (
                    <div
                      key={tIdx}
                      className={`flex flex-col ${isAgent ? "items-start" : "items-end"} space-y-0.5`}
                    >
                      <span className="text-[10px] font-bold text-slate-400 px-1 flex items-center gap-1">
                        {isAgent ? (
                          <>
                            <Sparkles className="w-3 h-3 text-amber-500" />
                            {turn.speaker}
                          </>
                        ) : (
                          <>
                            <User className="w-3 h-3 text-slate-400" />
                            {turn.speaker}
                          </>
                        )}
                      </span>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2 leading-relaxed ${
                          isAgent
                            ? "bg-slate-100 text-slate-900 border border-slate-200/80"
                            : "bg-gradient-to-r from-amber-500 to-orange-600 text-white font-medium"
                        }`}
                      >
                        {turn.text}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Reschedule Inline Box */}
        {showReschedule && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-sky-700" />
                Reschedule Callback Time
              </p>
              <button
                onClick={() => setShowReschedule(false)}
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-700 mb-1 block">
                  New Callback Time ({rescheduleTimezone})
                </label>
                <input
                  type="datetime-local"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-700 mb-1 block">
                  Timezone (Default: EST)
                </label>
                <select
                  value={rescheduleTimezone}
                  onChange={(e) => setRescheduleTimezone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {RESCHEDULE_TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-700 mb-1 block">Notes (optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Author requested after 3 PM"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            {previewDate && !Number.isNaN(previewDate.getTime()) && (
              <div className="rounded-xl border border-sky-200 bg-white/95 px-3.5 py-2.5 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-bold text-sky-900">
                  Selected ({rescheduleTimezone}):{" "}
                  <span className="font-mono text-slate-900">
                    {formatDateInTimezone(previewDate, rescheduleTimezone)}
                  </span>
                </span>
                <span className="font-semibold text-emerald-800">
                  🇺🇸 US EST: <span className="font-mono">{formatUsEasternTime(previewDate)}</span>
                </span>
                <span className="font-semibold text-indigo-800">
                  🇵🇰 Your PKT: <span className="font-mono">{formatPakistanTime(previewDate)}</span>
                </span>
                {clientTzInfo.isDifferentFromEst && clientTzInfo.abbrev !== "PKT" && (
                  <span className="font-semibold text-amber-800">
                    🕒 Client ({clientTzInfo.abbrev}):{" "}
                    <span className="font-mono">
                      {formatAuthorLocalTime(previewDate, call.phoneNumber, call.preferredTimezone, call.context)}
                    </span>
                  </span>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setShowReschedule(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleReschedule}
                disabled={isPending || !newTime}
                className="px-4 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 transition-colors shadow-2xs"
              >
                {isPending ? "Saving…" : "Save New Callback Time"}
              </button>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            onClick={handleCallNow}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-sm font-bold hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 transition-all shadow-sm shadow-emerald-500/20"
          >
            <Phone className="w-4 h-4" />
            {isPending ? "Connecting…" : `Call Now with ${advisorLabel}`}
          </button>

          <button
            onClick={() => setShowReschedule(!showReschedule)}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-300 text-sky-950 bg-sky-50 text-sm font-bold hover:bg-sky-100 disabled:opacity-50 transition-colors"
          >
            <Calendar className="w-4 h-4 text-sky-700" />
            Reschedule
          </button>

          {call.chatId && (
            <Link
              href={`/chats/${call.chatId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 text-amber-950 bg-amber-50 text-sm font-bold hover:bg-amber-100 transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-amber-600" />
              Message Instead
            </Link>
          )}

          <button
            type="button"
            onClick={() => setShowEmailModal(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-bold transition-colors cursor-pointer ${
              call.emailDraftStatus === "pending_approval" && !call.emailSent
                ? "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                : "border-indigo-300 bg-indigo-50 text-indigo-900 hover:bg-indigo-100"
            }`}
          >
            <Mail className="w-4 h-4" />
            {call.emailDraftStatus === "pending_approval" && !call.emailSent
              ? "Review & Send Email"
              : call.emailSent
                ? "Send Another Email"
                : "Generate / Send Email"}
          </button>

          <button
            onClick={handleCancel}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-bold hover:bg-slate-50 disabled:opacity-50 transition-colors ml-auto"
          >
            <X className="w-4 h-4 text-slate-400" />
            Cancel Call
          </button>
        </div>
      </div>

      <LeadContextEmailModal
        leadId={call.leadId}
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        onSuccess={refreshAll}
      />
    </div>
  );
}
