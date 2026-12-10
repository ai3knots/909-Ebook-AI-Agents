"use client";

import React, { useState, useEffect } from "react";
import { 
  MessageCircle, 
  PhoneCall, 
  Clock, 
  Code2, 
  Layers, 
  PlayCircle, 
  Sparkles,
  GitCommit,
  Mail,
  CheckCircle2,
  Calendar,
  RefreshCw,
  Send,
  User,
  Paperclip,
  FileText,
  ExternalLink,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import LeadChatHistoryTab from "./LeadChatHistoryTab";
import LeadUnifiedTimelineTab from "./LeadUnifiedTimelineTab";
import LeadContextEmailModal from "./LeadContextEmailModal";
import { formatCallbackDisplay } from "@/lib/callScheduleHelper";
import { diagnoseCallFailure } from "@/lib/telephonyDiagnostics";
import { syncEmailsAction, sendNewEmailAction } from "@/actions/emailCenter.actions";

interface LeadEngagementHistoryProps {
  lead: any;
  logs: any[];
  chats: any[];
}

export default function LeadEngagementHistory({
  lead,
  logs,
  chats = [],
}: LeadEngagementHistoryProps) {
  // Determine smart default tab:
  // If chats exist and no calls yet, default to chat. If both exist, default to chat as the initial entry point.
  const hasChats = Array.isArray(chats) && chats.length > 0;
  const hasCalls = Array.isArray(logs) && logs.length > 0;

  const defaultTab: "chat" | "timeline" | "emails" | "unified" | "raw" = hasChats
    ? "chat"
    : hasCalls
    ? "timeline"
    : "chat";

  const [activeTab, setActiveTab] = useState<"chat" | "timeline" | "emails" | "unified" | "raw">(defaultTab);
  const [isPolling, setIsPolling] = useState(
    ["initiating", "in_progress", "ringing"].includes(lead.callStatus)
  );
  const router = useRouter();

  const [isSyncingEmails, setIsSyncingEmails] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);

  const [leadReplyAttachments, setLeadReplyAttachments] = useState<any[]>([]);
  const [isUploadingLeadFile, setIsUploadingLeadFile] = useState(false);
  const leadFileInputRef = React.useRef<HTMLInputElement>(null);

  const handleLeadFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingLeadFile(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`"${file.name}" exceeds 25 MB limit.`);
          continue;
        }
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/emails/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.attachment) {
          setLeadReplyAttachments((prev) => [...prev, data.attachment]);
          toast.success(`Attached: ${file.name}`);
        } else {
          toast.error(data.error || `Failed to attach ${file.name}`);
        }
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file");
    } finally {
      setIsUploadingLeadFile(false);
      if (leadFileInputRef.current) leadFileInputRef.current.value = "";
    }
  };

  const handleRemoveLeadAttachment = (idxToRemove: number) => {
    setLeadReplyAttachments((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleSyncLeadEmails = async () => {
    setIsSyncingEmails(true);
    try {
      const res = await syncEmailsAction();
      if (res.success) {
        toast.success(
          res.newCount > 0
            ? `Sync complete! ${res.newCount} new email(s) found.`
            : "Mailbox checked: Up to date."
        );
        router.refresh();
      } else {
        toast.error(res.error || "Sync failed");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to check email replies");
    } finally {
      setIsSyncingEmails(false);
    }
  };

  const handleSendLeadReply = async () => {
    if (!replyBody.trim()) {
      toast.error("Please enter a reply message.");
      return;
    }
    const leadEmail = lead.email;
    if (!leadEmail || !leadEmail.includes("@")) {
      toast.error("This lead does not have a valid email address.");
      return;
    }

    setIsSendingReply(true);
    try {
      const res = await sendNewEmailAction({
        leadId: lead._id,
        to: leadEmail,
        recipientName: `${lead.firstName || ""} ${lead.lastName || ""}`.trim() || "Author",
        subject: `Re: Following up on your book project with Marketing & Publishing Studio`,
        body: replyBody.trim(),
        scenario: "general",
        attachments: leadReplyAttachments.length > 0 ? leadReplyAttachments : undefined,
      });

      if (res.success) {
        toast.success("Email reply sent!");
        setReplyBody("");
        setLeadReplyAttachments([]);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to deliver email reply.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to deliver email reply.");
    } finally {
      setIsSendingReply(false);
    }
  };

  // Total message count across all chats
  const totalMessagesCount = Array.isArray(chats)
    ? chats.reduce((acc, c) => acc + (c.messages?.length || 0), 0)
    : 0;
  const attemptsCount = Array.isArray(logs) ? logs.length : 0;

  // Aggregate sent emails from lead.emailHistory + any sent chat followUpEmailDraft not yet recorded
  const emailEntries = React.useMemo(() => {
    const entries: any[] = Array.isArray(lead?.emailHistory) ? [...lead.emailHistory] : [];
    if (Array.isArray(chats)) {
      for (const c of chats) {
        const d = c?.followUpEmailDraft;
        if (d?.status === "sent" && d?.subject && d?.body) {
          const dup = entries.some(
            (e) =>
              e.subject === d.subject &&
              e.recipientEmail === d.recipientEmail
          );
          if (!dup) {
            entries.push({
              _id: `chat_draft_${c._id}`,
              recipientEmail: d.recipientEmail,
              recipientName: d.recipientName,
              subject: d.subject,
              body: d.body,
              advisorEmail: d.advisorEmail,
              ccEmail: d.ccEmail,
              sentBy: d.sentBy || "human_approved",
              sentAt: d.sentAt || c.updatedAt || new Date().toISOString(),
            });
          }
        }
      }
    }
    return entries;
  }, [lead?.emailHistory, chats]);
  const emailsCount = emailEntries.length;

  // Poll call status when outbound call is actively ringing or connecting
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isPolling) {
      interval = setInterval(async () => {
        try {
          const res = await fetch(`/api/leads/${lead._id}/check-status`);
          const data = await res.json();
          if (data.updated) {
            router.refresh();
            if (["completed", "failed"].includes(data.call_status)) {
              setIsPolling(false);
            }
          }
        } catch (error) {
          console.error("Polling error", error);
        }
      }, 4000);
    }
    return () => clearInterval(interval);
  }, [isPolling, lead._id, router]);

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-100">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Customer Journey & Engagement History</span>
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Complete interaction record across Website Live Chat, Social Messaging, and AI Voice Calls
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasChats && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
              💬 {totalMessagesCount} Message{totalMessagesCount === 1 ? "" : "s"}
            </span>
          )}
          {hasCalls && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
              📞 {attemptsCount} Call{attemptsCount === 1 ? "" : "s"}
            </span>
          )}
          {emailsCount > 0 && (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              ✉️ {emailsCount} Email{emailsCount === 1 ? "" : "s"} Sent
            </span>
          )}
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 sm:gap-4 border-b border-slate-200 mb-6 overflow-x-auto pb-1">
        {/* Chat History Tab */}
        <button
          onClick={() => setActiveTab("chat")}
          className={`pb-3 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 ${
            activeTab === "chat"
              ? "border-b-2 border-amber-500 text-amber-600 font-extrabold"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <MessageCircle size={16} />
          <span>Chat Messages</span>
          {totalMessagesCount > 0 && (
            <span
              className={`text-[11px] font-extrabold px-1.5 py-0.2 rounded-md ${
                activeTab === "chat" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"
              }`}
            >
              {totalMessagesCount}
            </span>
          )}
        </button>

        {/* Voice Call History Tab */}
        <button
          onClick={() => setActiveTab("timeline")}
          className={`pb-3 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 ${
            activeTab === "timeline"
              ? "border-b-2 border-amber-500 text-amber-600 font-extrabold"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <PhoneCall size={16} />
          <span>Voice Calls</span>
          {attemptsCount > 0 && (
            <span
              className={`text-[11px] font-extrabold px-1.5 py-0.2 rounded-md ${
                activeTab === "timeline" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"
              }`}
            >
              {attemptsCount}
            </span>
          )}
        </button>

        {/* Emails Sent Tab */}
        <button
          onClick={() => setActiveTab("emails")}
          className={`pb-3 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 ${
            activeTab === "emails"
              ? "border-b-2 border-amber-500 text-amber-600 font-extrabold"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <Mail size={16} />
          <span>Emails Sent</span>
          {emailsCount > 0 && (
            <span
              className={`text-[11px] font-extrabold px-1.5 py-0.2 rounded-md ${
                activeTab === "emails" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
              }`}
            >
              {emailsCount}
            </span>
          )}
        </button>

        {/* Unified Activity Timeline Tab */}
        <button
          onClick={() => setActiveTab("unified")}
          className={`pb-3 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 ${
            activeTab === "unified"
              ? "border-b-2 border-amber-500 text-amber-600 font-extrabold"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <GitCommit size={16} />
          <span>Unified Activity</span>
        </button>

        {/* Raw Diagnostics Tab */}
        <button
          onClick={() => setActiveTab("raw")}
          className={`pb-3 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 ${
            activeTab === "raw"
              ? "border-b-2 border-amber-500 text-amber-600 font-extrabold"
              : "text-slate-400 hover:text-slate-600"
          }`}
        >
          <Code2 size={16} />
          <span>Diagnostics</span>
        </button>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === "chat" && (
          <LeadChatHistoryTab chats={chats} lead={lead} />
        )}

        {activeTab === "timeline" && (
          <div className="space-y-6">
            {logs.length === 0 ? (
              <div className="text-center py-16 text-slate-500 font-medium bg-slate-50 rounded-2xl border border-slate-100 border-dashed">
                <PhoneCall size={24} className="text-slate-400 mx-auto mb-2" />
                <h3 className="text-sm font-extrabold text-slate-800">No Call Attempts Recorded</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Click &quot;Call Author Now&quot; to review the dynamic conversation context and trigger an AI outbound call.
                </p>
              </div>
            ) : (
              logs.map((log: any, index: number) => {
                const attemptNum = attemptsCount - index;
                const isFailed = ["failed", "canceled", "error"].includes((log.callStatus || "").toLowerCase());
                const isCompleted = ["completed", "done"].includes((log.callStatus || "").toLowerCase());
                const hasFollowUp = log.followUpRequired || !!log.preferredCallbackTime || !!log.followUpContext;

                return (
                  <div key={log._id} className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                    {/* Attempt Header */}
                    <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap justify-between items-center gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-sm">Attempt #{attemptNum}</span>
                        <span suppressHydrationWarning className="text-slate-400 text-xs font-medium">
                          • {new Date(log.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} at {new Date(log.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {log.callOutcome && (
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-extrabold bg-amber-50 text-amber-800 border border-amber-200/80">
                            {log.callOutcome}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                            isCompleted
                              ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                              : isFailed
                              ? "bg-red-50 text-red-600 border border-red-200"
                              : "bg-amber-50 text-amber-600 border border-amber-200"
                          }`}
                        >
                          {log.callStatus}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 bg-white space-y-4">
                      {/* Follow-Up / Callback Box if extracted */}
                      {hasFollowUp && (
                        <div className="p-4 bg-amber-50/80 border border-amber-200/80 rounded-xl space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                              <Clock size={14} className="text-amber-600" />
                              Extracted Follow-Up Context
                            </span>
                            {log.preferredCallbackTime && (
                              <span className="text-xs font-extrabold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-md">
                                📅{" "}
                                {formatCallbackDisplay({
                                  preferredCallbackTime: log.preferredCallbackTime,
                                  preferredTimezone: lead?.preferredTimezone,
                                  context: log.followUpContext || lead?.context,
                                  phoneNumber: lead?.phoneNumber,
                                }).combinedText}
                              </span>
                            )}
                          </div>
                          {log.followUpContext && (
                            <p className="text-xs text-slate-700 font-medium leading-relaxed">
                              {log.followUpContext}
                            </p>
                          )}
                          {(log.bookTopic || log.servicesDiscussed) && (
                            <div className="pt-2 border-t border-amber-200/60 text-xs text-slate-600 flex flex-wrap gap-3">
                              {log.bookTopic && (
                                <span>📖 <strong>Topic:</strong> {log.bookTopic}</span>
                              )}
                              {log.servicesDiscussed && (
                                <span>🛠️ <strong>Services:</strong> {log.servicesDiscussed}</span>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {isFailed ? (() => {
                        const diag = diagnoseCallFailure({
                          errorReason: log.callErrorReason,
                          callSummary: log.callSummary,
                          callOutcome: log.callOutcome,
                          sipCode: log.sipCode,
                          dialDurationMs: log.dialDurationMs,
                          callDurationSecs: log.callDurationSecs,
                        });
                        const verdictText = log.failureVerdict || diag.verdict;
                        const actionText = log.recommendedAction || diag.recommendedAction;
                        const badgeColors =
                          diag.severity === "danger"
                            ? "bg-rose-100 text-rose-800 border-rose-200"
                            : diag.severity === "warning"
                              ? "bg-amber-100 text-amber-900 border-amber-200"
                              : "bg-sky-100 text-sky-800 border-sky-200";
                        return (
                          <div className="bg-red-50/70 p-4 rounded-xl border border-red-100 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-extrabold border ${badgeColors}`}>
                                {diag.badgeLabel}
                              </span>
                              {typeof log.dialDurationMs === "number" && log.dialDurationMs > 0 && (
                                <span className="font-mono text-[11px] font-bold text-slate-500">
                                  Dial setup: {(log.dialDurationMs / 1000).toFixed(1)}s
                                </span>
                              )}
                            </div>

                            <p className="text-slate-700 font-semibold leading-relaxed">
                              {verdictText}
                            </p>

                            <div className="bg-white/90 border border-slate-200/80 rounded-lg px-3 py-2 text-[11px] text-slate-700 font-medium">
                              <span className="font-extrabold text-slate-900">Recommended Action:</span>{" "}
                              {actionText}
                            </div>

                            {(log.callErrorReason || log.callSummary) && (
                              <p className="text-[11px] text-red-700/80 font-mono truncate" title={log.callErrorReason || log.callSummary}>
                                Technical detail: {log.callErrorReason || log.callSummary}
                              </p>
                            )}
                          </div>
                        );
                      })() : (
                        <div className="space-y-4">
                          {log.callStatus === "completed" && (
                            <div>
                              <h4 className="text-xs font-bold text-slate-500 mb-1.5 uppercase tracking-wide">
                                AI Call Summary
                              </h4>
                              <div className="text-sm text-slate-700 leading-relaxed font-medium bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                                {log.callSummary || "Conversation completed successfully."}
                              </div>
                            </div>
                          )}

                          {log.elevenlabsConversationId && (
                            <div className="pt-2">
                              <div className="flex items-center justify-between mb-2">
                                <h4 className="text-xs font-bold text-slate-700">Call Audio Playback</h4>
                                <Link
                                  href={`/conversations/${log.elevenlabsConversationId}`}
                                  className="text-xs font-bold text-indigo-600 hover:text-indigo-700 transition-colors flex items-center gap-1"
                                >
                                  <PlayCircle size={14} />
                                  View Full Turn-by-Turn Transcript
                                </Link>
                              </div>
                              <audio
                                controls
                                className="w-full h-9 rounded-full"
                                src={`/api/conversations/${log.elevenlabsConversationId}/audio`}
                              >
                                Your browser does not support the audio element.
                              </audio>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === "emails" && (
          <div className="space-y-5">
            {/* Top Action Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-800">
                  Email Thread with {lead.firstName || "Author"}
                </span>
                {lead.email ? (
                  <span className="text-xs text-slate-500 font-mono">
                    ({lead.email})
                  </span>
                ) : (
                  <span className="text-xs text-amber-600 font-semibold">
                    (No email saved on lead)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncLeadEmails}
                  disabled={isSyncingEmails}
                  className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 shadow-2xs"
                >
                  <RefreshCw size={13} className={isSyncingEmails ? "animate-spin" : ""} />
                  <span>{isSyncingEmails ? "Checking Mailbox..." : "Check for Replies"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowEmailModal(true)}
                  className="px-3.5 py-1.5 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 rounded-xl flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>Generate / Send Email</span>
                </button>
              </div>
            </div>

            {/* Conversation Thread */}
            {emailEntries.length === 0 ? (
              <div className="text-center py-16 text-slate-500 font-medium bg-slate-50 rounded-2xl border border-slate-100 border-dashed">
                <Mail size={24} className="text-slate-400 mx-auto mb-2" />
                <h3 className="text-sm font-extrabold text-slate-800">No Emails in Thread Yet</h3>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Click &quot;Generate / Send Email&quot; above to compose and dispatch an AI context email or manual consultant message.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {emailEntries.map((entry: any, idx: number) => {
                  const isInbound =
                    entry.direction === "inbound" ||
                    entry.sentBy === "client_reply" ||
                    entry.scenario === "client_reply";

                  if (isInbound) {
                    return (
                      <div
                        key={entry._id || idx}
                        className="border border-indigo-200 rounded-2xl overflow-hidden bg-white shadow-xs max-w-3xl mr-auto"
                      >
                        <div className="px-4 py-3 bg-indigo-50/80 border-b border-indigo-200/80 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-indigo-600 text-white">
                              Author Reply
                            </span>
                            <span className="text-xs font-extrabold text-indigo-950">
                              From: {entry.recipientName || lead.firstName || "Author"}
                            </span>
                            {entry.recipientEmail && (
                              <span className="text-[11px] text-indigo-800 font-mono">
                                ({entry.recipientEmail})
                              </span>
                            )}
                          </div>
                          <span suppressHydrationWarning className="text-[11px] text-indigo-700 font-semibold">
                            {entry.sentAt
                              ? new Date(entry.sentAt).toLocaleString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })
                              : "Received"}
                          </span>
                        </div>
                        <div className="p-4 space-y-2">
                          <p className="text-xs font-extrabold text-slate-900">
                            Subject: {entry.subject}
                          </p>
                          <div className="text-xs text-slate-800 font-medium leading-relaxed whitespace-pre-line bg-indigo-50/30 p-3.5 rounded-xl border border-indigo-100">
                            {entry.body}
                          </div>

                          {/* Inbound Attachments */}
                          {Array.isArray(entry.attachments) && entry.attachments.length > 0 && (
                            <div className="pt-2 border-t border-indigo-100 space-y-1.5">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                                <Paperclip size={11} /> Attachments ({entry.attachments.length})
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {entry.attachments.map((att: any, attIdx: number) => (
                                  <a
                                    key={attIdx}
                                    href={att.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-xs font-semibold text-slate-800 transition-colors shadow-2xs group"
                                  >
                                    <FileText size={13} className="text-indigo-600 group-hover:scale-110 transition-transform" />
                                    <span className="truncate max-w-[150px]">{att.filename}</span>
                                    {att.size ? (
                                      <span className="text-[10px] text-slate-400">
                                        ({(att.size / 1024 / 1024).toFixed(2)} MB)
                                      </span>
                                    ) : null}
                                    <ExternalLink size={10} className="text-slate-400 group-hover:text-indigo-600" />
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  // Outbound Email from Alex
                  return (
                    <div
                      key={entry._id || idx}
                      className="border border-emerald-200 rounded-2xl overflow-hidden bg-white shadow-xs max-w-3xl ml-auto"
                    >
                      <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <CheckCircle2 size={15} className="text-emerald-600" />
                          <span className="text-xs font-extrabold text-emerald-950">
                            Michael (Advisor) &bull; To:{" "}
                            <span className="font-mono">{entry.recipientEmail}</span>
                          </span>
                          {entry.scenario && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-white text-slate-700 border border-slate-200">
                              {String(entry.scenario).replace(/_/g, " ")}
                            </span>
                          )}
                          {entry.callScheduledState && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 ${
                                entry.callScheduledState === "scheduled"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              <Calendar size={10} />
                              {entry.callScheduledState === "scheduled"
                                ? `Call Scheduled${entry.scheduledTimeText ? ` (${entry.scheduledTimeText})` : ""}`
                                : "Call Not Scheduled"}
                            </span>
                          )}
                        </div>
                        <span suppressHydrationWarning className="text-[11px] text-emerald-800 font-semibold">
                          {entry.sentAt
                            ? new Date(entry.sentAt).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })
                            : "Sent"}
                          {entry.sentBy ? ` • ${String(entry.sentBy).replace(/_/g, " ")}` : ""}
                        </span>
                      </div>
                      <div className="p-4 space-y-2">
                        <p className="text-xs font-extrabold text-slate-900">
                          Subject: {entry.subject}
                        </p>
                        <div className="text-xs text-slate-700 font-medium leading-relaxed whitespace-pre-line bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                          {entry.body}
                        </div>

                        {/* Outbound Attachments */}
                        {Array.isArray(entry.attachments) && entry.attachments.length > 0 && (
                          <div className="pt-2 border-t border-emerald-100 space-y-1.5">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                              <Paperclip size={11} /> Attachments ({entry.attachments.length})
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {entry.attachments.map((att: any, attIdx: number) => (
                                <a
                                  key={attIdx}
                                  href={att.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-xs font-semibold text-slate-800 transition-colors shadow-2xs group"
                                >
                                  <FileText size={13} className="text-emerald-600 group-hover:scale-110 transition-transform" />
                                  <span className="truncate max-w-[150px]">{att.filename}</span>
                                  {att.size ? (
                                    <span className="text-[10px] text-slate-400">
                                      ({(att.size / 1024 / 1024).toFixed(2)} MB)
                                    </span>
                                  ) : null}
                                  <ExternalLink size={10} className="text-slate-400 group-hover:text-emerald-600" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick Reply Bar */}
            {lead.email && (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Send size={13} className="text-amber-600" />
                    Quick Reply to {lead.firstName || "Author"} ({lead.email})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(true)}
                    className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 transition-colors"
                  >
                    <Sparkles size={12} />
                    Open AI Context Generator
                  </button>
                </div>
                <textarea
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Type your reply to send immediately via email..."
                  rows={2}
                  className="w-full text-xs font-medium text-slate-800 placeholder-slate-400 bg-white border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all resize-none"
                />

                {/* Lead Quick Reply Attachments Controls */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="file"
                      multiple
                      ref={leadFileInputRef}
                      onChange={handleLeadFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => leadFileInputRef.current?.click()}
                      disabled={isUploadingLeadFile}
                      className="px-2.5 py-1 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingLeadFile ? (
                        <>
                          <RefreshCw size={11} className="animate-spin text-amber-500" />
                          <span>Uploading...</span>
                        </>
                      ) : (
                        <>
                          <Paperclip size={11} className="text-slate-500" />
                          <span>Attach Files</span>
                        </>
                      )}
                    </button>
                    {leadReplyAttachments.length > 0 && (
                      <span className="text-[11px] text-slate-500 font-semibold">
                        {leadReplyAttachments.length} attached
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSendLeadReply}
                    disabled={isSendingReply || (!replyBody.trim() && leadReplyAttachments.length === 0)}
                    className="px-4 py-2 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                  >
                    {isSendingReply ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send size={13} />
                        Send Reply
                      </>
                    )}
                  </button>
                </div>

                {/* Uploaded Attachment Chips */}
                {leadReplyAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {leadReplyAttachments.map((att, idx) => (
                      <div
                        key={idx}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 flex items-center gap-1.5 text-xs text-slate-700 shadow-2xs"
                      >
                        <Paperclip size={11} className="text-amber-600 shrink-0" />
                        <span className="truncate max-w-[150px] font-medium">{att.filename}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveLeadAttachment(idx)}
                          className="text-slate-400 hover:text-rose-600 transition-colors ml-1 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Email Composer Modal */}
            {showEmailModal && (
              <LeadContextEmailModal
                isOpen={showEmailModal}
                leadId={lead._id}
                onClose={() => setShowEmailModal(false)}
                onSuccess={() => {
                  setShowEmailModal(false);
                  router.refresh();
                }}
              />
            )}
          </div>
        )}

        {activeTab === "unified" && (
          <LeadUnifiedTimelineTab
            lead={lead}
            logs={logs}
            chats={chats}
            onSelectTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === "raw" && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-bold text-slate-500 mb-1 uppercase tracking-wider">
                Raw Call Logs ({logs.length})
              </p>
              <div className="bg-slate-900 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto max-h-[300px]">
                <pre>{JSON.stringify(logs, null, 2)}</pre>
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-500 mb-1 uppercase tracking-wider">
                Raw Chat Logs ({chats.length})
              </p>
              <div className="bg-slate-900 text-amber-300 p-4 rounded-xl font-mono text-xs overflow-x-auto max-h-[300px]">
                <pre>{JSON.stringify(chats, null, 2)}</pre>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
