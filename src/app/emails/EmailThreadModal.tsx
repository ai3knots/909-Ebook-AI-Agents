"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  X,
  Mail,
  User,
  Phone,
  BookOpen,
  Calendar,
  Send,
  Sparkles,
  ExternalLink,
  ArrowLeft,
  CheckCircle2,
  Clock,
  RefreshCw,
  Paperclip,
  FileText,
} from "lucide-react";
import {
  EmailListItemView,
  getEmailThreadAction,
  sendNewEmailAction,
} from "@/actions/emailCenter.actions";
import { sendLeadContextEmailAction } from "@/actions/followUpEmail.actions";
import LeadContextEmailModal from "@/app/leads/[id]/LeadContextEmailModal";

interface Props {
  initialItem: EmailListItemView | null;
  onClose: () => void;
  onThreadUpdated?: () => void;
}

export default function EmailThreadModal({
  initialItem,
  onClose,
  onThreadUpdated,
}: Props) {
  const [thread, setThread] = useState<EmailListItemView[]>([]);
  const [loading, setLoading] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  const [replyAttachments, setReplyAttachments] = useState<any[]>([]);
  const [isUploadingReplyFile, setIsUploadingReplyFile] = useState(false);
  const replyFileInputRef = React.useRef<HTMLInputElement>(null);

  const handleReplyFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingReplyFile(true);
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
          setReplyAttachments((prev) => [...prev, data.attachment]);
          toast.success(`Attached: ${file.name}`);
        } else {
          toast.error(data.error || `Failed to attach ${file.name}`);
        }
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file");
    } finally {
      setIsUploadingReplyFile(false);
      if (replyFileInputRef.current) replyFileInputRef.current.value = "";
    }
  };

  const handleRemoveReplyAttachment = (idxToRemove: number) => {
    setReplyAttachments((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  useEffect(() => {
    if (!initialItem) return;

    let isMounted = true;
    setLoading(true);

    getEmailThreadAction({
      threadId: initialItem.threadId,
      leadId: initialItem.lead?._id,
    })
      .then((res) => {
        if (!isMounted) return;
        if (res.success && res.thread.length > 0) {
          setThread(res.thread);
        } else {
          setThread([initialItem]);
        }
      })
      .catch(() => {
        if (isMounted) setThread([initialItem]);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [initialItem]);

  if (!initialItem) return null;

  const lead = initialItem.lead;
  const leadEmail =
    lead?.email ||
    (initialItem.direction === "inbound"
      ? initialItem.from.address
      : initialItem.to[0]?.address);
  const authorName =
    lead ? `${lead.firstName} ${lead.lastName}`.trim() : initialItem.from.name || "Author";

  const handleSendQuickReply = async () => {
    if (!replyBody.trim()) {
      toast.error("Please enter a reply message.");
      return;
    }
    if (!leadEmail) {
      toast.error("No recipient email address found.");
      return;
    }

    setSendingReply(true);
    try {
      const subject = initialItem.subject.startsWith("Re:")
        ? initialItem.subject
        : `Re: ${initialItem.subject}`;

      const res = await sendNewEmailAction({
        leadId: lead?._id || undefined,
        to: leadEmail,
        recipientName: authorName,
        subject,
        body: replyBody.trim(),
        scenario: "general",
        attachments: replyAttachments.length > 0 ? replyAttachments : undefined,
      });

      if (res.success) {
        toast.success("Reply email sent successfully!");
        setReplyBody("");
        setReplyAttachments([]);
        // Reload thread
        const updated = await getEmailThreadAction({
          threadId: initialItem.threadId,
          leadId: lead?._id,
        });
        if (updated.success) {
          setThread(updated.thread);
        }
        if (onThreadUpdated) onThreadUpdated();
      } else {
        toast.error(res.error || "Failed to send reply.");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to deliver reply.");
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                  Email Thread
                </span>
                {lead && (
                  <Link
                    href={`/leads/${lead._id}`}
                    target="_blank"
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 transition-colors"
                  >
                    View Lead Profile <ExternalLink size={12} />
                  </Link>
                )}
              </div>
              <h2 className="text-base font-extrabold text-slate-900 truncate mt-1">
                {initialItem.subject}
              </h2>
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Author Context Bar */}
          {lead && (
            <div className="px-6 py-2.5 bg-amber-50/50 border-b border-amber-100 flex flex-wrap items-center justify-between text-xs text-amber-950 gap-2">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="font-extrabold flex items-center gap-1">
                  <User size={13} className="text-amber-600" />
                  {authorName}
                </span>
                {lead.phoneNumber && (
                  <span className="flex items-center gap-1 text-slate-600 font-mono">
                    <Phone size={12} className="text-slate-400" />
                    {lead.phoneNumber}
                  </span>
                )}
                {lead.bookTopic && (
                  <span className="flex items-center gap-1 text-slate-700 font-medium">
                    <BookOpen size={12} className="text-amber-600" />
                    {lead.bookTopic}
                  </span>
                )}
              </div>

              {lead.preferredCallbackTime && (
                <span className="text-slate-600 text-[11px] font-semibold flex items-center gap-1">
                  <Calendar size={11} className="text-amber-600" />
                  Callback: {lead.preferredCallbackTime}
                </span>
              )}
            </div>
          )}

          {/* Messages Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/40">
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
                <RefreshCw size={24} className="animate-spin text-amber-500" />
                <span className="text-xs font-bold">Loading conversation thread...</span>
              </div>
            ) : thread.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs font-semibold">
                No messages found in this thread.
              </div>
            ) : (
              thread.map((msg, idx) => {
                const isInbound = msg.direction === "inbound";
                return (
                  <div
                    key={msg._id || idx}
                    className={`flex flex-col ${
                      isInbound ? "items-start" : "items-end"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl p-4 shadow-xs border ${
                        isInbound
                          ? "bg-white border-slate-200 text-slate-900 rounded-tl-xs"
                          : "bg-amber-50 border-amber-200 text-amber-950 rounded-tr-xs"
                      }`}
                    >
                      {/* Message Meta */}
                      <div className="flex items-center justify-between gap-3 text-[11px] pb-2 border-b border-slate-100 mb-2">
                        <div className="flex items-center gap-1.5 font-bold">
                          {isInbound ? (
                            <>
                              <span className="text-indigo-600 font-extrabold">
                                {msg.from.name || "Client"}
                              </span>
                              <span className="text-slate-400 font-mono text-[10px]">
                                ({msg.from.address})
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-amber-800 font-extrabold">
                                Alex (MPH Advisor)
                              </span>
                              {msg.scenario && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider bg-white text-slate-600 border border-amber-200">
                                  {msg.scenario.replace(/_/g, " ")}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <span className="text-slate-400 text-[10px] whitespace-nowrap">
                          {msg.sentAt
                            ? new Date(msg.sentAt).toLocaleString("en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>

                      {/* Message Content */}
                      <div className="text-xs leading-relaxed whitespace-pre-line font-medium text-slate-800">
                        {msg.textBody || msg.snippet}
                      </div>

                      {/* Attachments List */}
                      {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                            <Paperclip size={11} className="text-amber-600" />
                            Attachments ({msg.attachments.length})
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {msg.attachments.map((att, attIdx) => (
                              <a
                                key={attIdx}
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800 transition-colors shadow-2xs group"
                              >
                                <FileText size={14} className="text-indigo-600 group-hover:scale-110 transition-transform" />
                                <span className="truncate max-w-[170px]">{att.filename}</span>
                                {att.size ? (
                                  <span className="text-[10px] text-slate-400">
                                    ({(att.size / 1024 / 1024).toFixed(2)} MB)
                                  </span>
                                ) : null}
                                <ExternalLink size={11} className="text-slate-400 group-hover:text-indigo-600" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Quick Reply Box */}
          <div className="p-4 bg-white border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Send size={13} className="text-amber-600" />
                Reply to {authorName} ({leadEmail})
              </span>

              {lead && (
                <button
                  type="button"
                  onClick={() => setShowAiModal(true)}
                  className="px-2.5 py-1 text-xs font-extrabold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg flex items-center gap-1.5 transition-colors shadow-2xs"
                >
                  <Sparkles size={12} className="text-amber-600" />
                  Generate with AI (Scenario Mode)
                </button>
              )}
            </div>

            <div className="relative">
              <textarea
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write your email reply to the author..."
                rows={3}
                className="w-full text-xs font-medium text-slate-800 placeholder-slate-400 bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all resize-none"
              />
            </div>

            {/* Quick Reply Attachments Dropzone & Chips */}
            <div className="flex items-center justify-between">
              <input
                type="file"
                multiple
                ref={replyFileInputRef}
                onChange={handleReplyFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => replyFileInputRef.current?.click()}
                disabled={isUploadingReplyFile}
                className="px-2.5 py-1 text-xs font-bold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isUploadingReplyFile ? (
                  <>
                    <RefreshCw size={12} className="animate-spin text-amber-500" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Paperclip size={12} className="text-slate-500" />
                    <span>Attach Files</span>
                  </>
                )}
              </button>

              <span className="text-[11px] text-slate-400">
                {replyAttachments.length > 0 ? `${replyAttachments.length} file(s) attached` : "Max 25 MB"}
              </span>
            </div>

            {/* Quick Reply Uploaded Attachment Chips */}
            {replyAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {replyAttachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 flex items-center gap-1.5 text-xs text-slate-700"
                  >
                    <Paperclip size={11} className="text-amber-600 shrink-0" />
                    <span className="truncate max-w-[150px] font-medium">{att.filename}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveReplyAttachment(idx)}
                      className="text-slate-400 hover:text-rose-600 transition-colors ml-1 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleSendQuickReply}
                disabled={sendingReply || !replyBody.trim()}
                className="px-5 py-2 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl flex items-center gap-2 shadow-xs transition-all"
              >
                {sendingReply ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    Send Reply Email
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* AI Context Email Modal (Scenario mode) */}
      {showAiModal && lead && (
        <LeadContextEmailModal
          isOpen={showAiModal}
          leadId={lead._id}
          onClose={() => setShowAiModal(false)}
          onSuccess={() => {
            setShowAiModal(false);
            if (onThreadUpdated) onThreadUpdated();
            onClose();
          }}
        />
      )}
    </>
  );
}
