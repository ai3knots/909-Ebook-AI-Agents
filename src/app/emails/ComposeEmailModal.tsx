"use client";

import React, { useState, useEffect, useRef } from "react";
import toast from "react-hot-toast";
import {
  X,
  Mail,
  Send,
  User,
  Search,
  Sparkles,
  Link2,
  Calendar,
  BookOpen,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  FileText,
  Paperclip,
  File,
  Trash2,
} from "lucide-react";
import {
  searchLeadsForEmailAction,
  sendNewEmailAction,
} from "@/actions/emailCenter.actions";
import {
  generateLeadContextEmailAction,
  getFollowUpMailDefaultsAction,
} from "@/actions/followUpEmail.actions";
import type { LeadEmailScenario } from "@/models/Lead";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onEmailSent?: () => void;
  initialLeadId?: string;
}

export default function ComposeEmailModal({
  isOpen,
  onClose,
  onEmailSent,
  initialLeadId,
}: Props) {
  const [mode, setMode] = useState<"lead" | "independent">("lead");

  // Lead search & selection
  const [leadQuery, setLeadQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchingLeads, setSearchingLeads] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [selectedLead, setSelectedLead] = useState<any | null>(null);

  // Email form fields
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [selectedScenario, setSelectedScenario] = useState<LeadEmailScenario | "auto">("auto");
  const [includePrices, setIncludePrices] = useState(true);

  // Attachments state
  const [attachments, setAttachments] = useState<
    Array<{
      filename: string;
      contentType: string;
      size: number;
      url: string;
      localPath?: string;
    }>
  >([]);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Loading states
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 25 * 1024 * 1024) {
          toast.error(`File "${file.name}" exceeds 25 MB limit.`);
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
          setAttachments((prev) => [...prev, data.attachment]);
          toast.success(`Attached: ${file.name}`);
        } else {
          toast.error(data.error || `Failed to attach ${file.name}`);
        }
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAttachment = (idxToRemove: number) => {
    setAttachments((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  // Initial lead search + DB/.env sender/CC defaults on mount or when opening
  useEffect(() => {
    if (!isOpen) return;

    getFollowUpMailDefaultsAction()
      .then((defaults) => {
        if (!defaults) return;
        if (defaults.advisorEmail) setSenderEmail(defaults.advisorEmail);
        if (defaults.ccEmail) setCcEmail((prev) => prev || defaults.ccEmail);
      })
      .catch(() => {});

    searchLeadsForEmailAction("").then((res) => {
      if (res.success && res.leads) {
        setSearchResults(res.leads);
        if (initialLeadId) {
          const match = res.leads.find((l: any) => l._id === initialLeadId);
          if (match) {
            handleSelectLead(match);
          }
        }
      }
    });
  }, [isOpen, initialLeadId]);

  // Debounced search
  useEffect(() => {
    if (mode !== "lead" || !isOpen) return;

    const timer = setTimeout(() => {
      setSearchingLeads(true);
      searchLeadsForEmailAction(leadQuery)
        .then((res) => {
          if (res.success && res.leads) {
            setSearchResults(res.leads);
          }
        })
        .finally(() => setSearchingLeads(false));
    }, 250);

    return () => clearTimeout(timer);
  }, [leadQuery, mode, isOpen]);

  // Close search dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSearchResults(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (!isOpen) return null;

  const handleSelectLead = (lead: any) => {
    setSelectedLead(lead);
    setShowSearchResults(false);
    setRecipientEmail(lead.email || "");
    const fullName = `${lead.firstName || ""} ${lead.lastName || ""}`.trim() || "Author";
    setRecipientName(fullName);

    // Auto-fill a smart default subject
    if (!subject) {
      setSubject(`Marketing & Publishing Studio — Follow-Up for ${lead.firstName || "Author"}`);
    }
  };

  const handleClearLead = () => {
    setSelectedLead(null);
    setRecipientEmail("");
    setRecipientName("");
    setSubject("");
    setBody("");
  };

  // AI Generation
  const handleGenerateAi = async () => {
    if (mode === "lead" && selectedLead) {
      setIsGeneratingAi(true);
      try {
        const res = await generateLeadContextEmailAction(selectedLead._id, {
          mode: selectedScenario,
          includePrices,
        });

        if (res.success && res.draft) {
          setSubject(res.draft.subject || subject);
          setBody(res.draft.body || "");
          if (res.draft.recipientEmail && !recipientEmail) {
            setRecipientEmail(res.draft.recipientEmail);
          }
          toast.success("AI draft generated successfully!");
        } else {
          toast.error(res.error || "Failed to generate email.");
        }
      } catch (err: any) {
        toast.error(err.message || "Failed to generate AI email.");
      } finally {
        setIsGeneratingAi(false);
      }
    } else {
      // Independent AI generation placeholder
      toast.error("Please select a Lead to use AI Scenario Generation, or type your message directly.");
    }
  };

  // Send Email Action
  const handleSend = async () => {
    if (!recipientEmail.trim() || !recipientEmail.includes("@")) {
      toast.error("Please enter a valid recipient email address.");
      return;
    }
    if (!subject.trim()) {
      toast.error("Please provide an email subject.");
      return;
    }
    if (!body.trim()) {
      toast.error("Please write the email body message.");
      return;
    }

    setIsSending(true);
    try {
      const res = await sendNewEmailAction({
        to: recipientEmail.trim(),
        recipientName: recipientName.trim(),
        subject: subject.trim(),
        body: body.trim(),
        cc: ccEmail.trim(),
        leadId: selectedLead?._id,
        scenario: selectedScenario !== "auto" ? selectedScenario : undefined,
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      if (res.success) {
        toast.success(
          res.isLinkedToLead
            ? "Email sent & linked to Lead profile!"
            : "Independent email sent successfully!"
        );
        if (onEmailSent) onEmailSent();
        onClose();
      } else {
        toast.error(res.error || "Failed to deliver email.");
      }
    } catch (err: any) {
      toast.error(err.message || "Error sending email.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-amber-100 text-amber-800 border border-amber-200">
              <Mail size={18} />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Compose New Email
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Sent from <span className="font-mono text-slate-700">{senderEmail || "Configured Mailbox"}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Selector Toggle */}
        <div className="p-5 pb-0">
          <div className="p-1 bg-slate-100 rounded-2xl grid grid-cols-2 gap-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode("lead")}
              className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
                mode === "lead"
                  ? "bg-white text-slate-900 shadow-xs font-extrabold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Link2 size={14} className={mode === "lead" ? "text-amber-600" : ""} />
              <span>Link to Lead (Author CRM)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("independent");
                setSelectedLead(null);
              }}
              className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
                mode === "independent"
                  ? "bg-white text-slate-900 shadow-xs font-extrabold"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Mail size={14} className={mode === "independent" ? "text-amber-600" : ""} />
              <span>Independent Email</span>
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Mode 1: Lead Selector */}
          {mode === "lead" && (
            <div className="space-y-3">
              {!selectedLead ? (
                <div ref={searchBoxRef} className="relative">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Select Author / Lead
                  </label>
                  <div className="relative">
                    <Search
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={leadQuery}
                      onChange={(e) => {
                        setLeadQuery(e.target.value);
                        setShowSearchResults(true);
                      }}
                      onFocus={() => setShowSearchResults(true)}
                      placeholder="Search author by name, email, phone, or book topic..."
                      className="w-full pl-10 pr-4 py-2.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                    />
                    {searchingLeads && (
                      <RefreshCw
                        size={14}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 animate-spin"
                      />
                    )}
                  </div>

                  {/* Dropdown Results */}
                  {showSearchResults && (
                    <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl z-30 divide-y divide-slate-100">
                      {searchResults.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400 font-medium">
                          No leads matching &quot;{leadQuery}&quot;
                        </div>
                      ) : (
                        searchResults.map((l) => (
                          <div
                            key={l._id}
                            onClick={() => handleSelectLead(l)}
                            className="p-3 hover:bg-amber-50/50 cursor-pointer transition-colors flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-extrabold text-slate-900 truncate">
                                {l.firstName} {l.lastName}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate flex items-center gap-2 mt-0.5">
                                {l.email && <span className="font-mono">{l.email}</span>}
                                {l.phoneNumber && <span>&bull; {l.phoneNumber}</span>}
                              </div>
                            </div>

                            {l.bookTopic && (
                              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 truncate max-w-[140px]">
                                {l.bookTopic}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Selected Lead Chip & Context Card */
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-white">
                        Linked Lead
                      </span>
                      <span className="text-xs font-extrabold text-amber-950">
                        {selectedLead.firstName} {selectedLead.lastName}
                      </span>
                      {selectedLead.phoneNumber && (
                        <span className="text-xs text-slate-600 font-mono">
                          ({selectedLead.phoneNumber})
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleClearLead}
                      className="text-xs font-bold text-slate-500 hover:text-rose-600 transition-colors"
                    >
                      Change Lead
                    </button>
                  </div>

                  <div className="text-xs text-amber-900 flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-amber-200/60 font-medium">
                    {selectedLead.bookTopic && (
                      <span className="flex items-center gap-1">
                        <BookOpen size={12} className="text-amber-700" />
                        Book: <strong>{selectedLead.bookTopic}</strong>
                      </span>
                    )}
                    {selectedLead.preferredCallbackTime ? (
                      <span className="flex items-center gap-1 text-emerald-800 font-bold">
                        <Calendar size={12} />
                        Callback: {selectedLead.preferredCallbackTime}
                      </span>
                    ) : (
                      <span className="text-slate-500">
                        (No callback scheduled)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* AI Scenario Selector (when lead is selected) */}
              {selectedLead && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Sparkles size={13} className="text-amber-500" />
                      AI Email Scenario
                    </label>

                    <button
                      type="button"
                      onClick={handleGenerateAi}
                      disabled={isGeneratingAi}
                      className="px-3 py-1 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] rounded-xl flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingAi ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" />
                          Generating...
                        </>
                      ) : (
                        <>
                          <Sparkles size={12} />
                          Generate Draft with AI
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: "auto", label: "Auto-Detect" },
                      { id: "plans_roadmap", label: "Plans & Roadmap" },
                      { id: "call_scheduled", label: "Call Reminder" },
                      { id: "general", label: "General Follow-Up" },
                      { id: "call_not_scheduled", label: "Call Not Scheduled" },
                    ].map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setSelectedScenario(sc.id as any)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          selectedScenario === sc.id
                            ? "bg-amber-500 text-white shadow-2xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  {selectedScenario === "plans_roadmap" && (
                    <div className="flex items-center gap-2 pt-1 text-xs">
                      <span className="text-slate-600 font-semibold">Pricing:</span>
                      <button
                        type="button"
                        onClick={() => setIncludePrices(true)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          includePrices ? "bg-emerald-100 text-emerald-800" : "bg-white border text-slate-500"
                        }`}
                      >
                        With Prices ($499 / $999 / $1,499)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludePrices(false)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          !includePrices ? "bg-amber-100 text-amber-800" : "bg-white border text-slate-500"
                        }`}
                      >
                        Without Prices
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Email Fields: Recipient, CC, Subject, Body */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Recipient Email (To) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="author@example.com"
                  className="w-full px-3.5 py-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Recipient Name
                </label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Author Name"
                  className="w-full px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                CC Email
              </label>
              <input
                type="text"
                value={ccEmail}
                onChange={(e) => setCcEmail(e.target.value)}
                placeholder={ccEmail || "Configured CC Email (DB / .env)"}
                className="w-full px-3.5 py-2 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Email Subject <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject line..."
                className="w-full px-3.5 py-2 text-xs font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Email Message Body <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write your email content..."
                rows={9}
                className="w-full px-3.5 py-2.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all leading-relaxed whitespace-pre-line"
              />
            </div>

            {/* Attachment Dropzone & Attachment Chips */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw size={13} className="animate-spin text-amber-500" />
                      <span>Uploading file...</span>
                    </>
                  ) : (
                    <>
                      <Paperclip size={13} className="text-slate-500" />
                      <span>Attach Files (PDF, Word, Images, etc.)</span>
                    </>
                  )}
                </button>

                <span className="text-[11px] text-slate-400">
                  Max 25 MB per file
                </span>
              </div>

              {/* Uploaded Attachment Chips */}
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {attachments.map((att, idx) => (
                    <div
                      key={idx}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 flex items-center gap-2 text-xs font-medium text-slate-800"
                    >
                      <Paperclip size={12} className="text-amber-600 shrink-0" />
                      <span className="truncate max-w-[180px] font-semibold">
                        {att.filename}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {att.size ? `${(att.size / 1024 / 1024).toFixed(2)} MB` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(idx)}
                        className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer ml-1"
                        title="Remove file"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500">
            {mode === "lead" && selectedLead ? (
              <span className="text-emerald-700 font-bold flex items-center gap-1">
                <CheckCircle2 size={13} />
                Will link to Lead profile &amp; Lead Emails tab
              </span>
            ) : (
              <span className="text-slate-500 font-medium">
                Sending as independent outbound email
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-200/50 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={isSending || !recipientEmail || !subject || !body}
              className="px-5 py-2.5 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl flex items-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              {isSending ? (
                <>
                  <RefreshCw size={13} className="animate-spin" />
                  Sending via SMTP...
                </>
              ) : (
                <>
                  <Send size={13} />
                  Send Email Now
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

