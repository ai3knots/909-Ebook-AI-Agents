"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  Mail,
  Send,
  Sparkles,
  Loader2,
  Calendar,
  AlertCircle,
  CheckCircle2,
  PhoneOff,
  Clock,
  ShieldCheck,
  Zap,
  Save,
} from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import {
  getLeadEmailContextPreviewAction,
  generateLeadContextEmailAction,
  saveLeadEmailDraftAction,
  sendLeadContextEmailAction,
  updateEmailApprovalSettingAction,
} from "@/actions/followUpEmail.actions";
import type { LeadEmailScenario } from "@/models/Lead";

interface LeadContextEmailModalProps {
  leadId: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const SCENARIO_OPTIONS: Array<{
  id: "auto" | LeadEmailScenario;
  label: string;
  hint: string;
}> = [
  { id: "auto", label: "Auto-Detect Context", hint: "Follows current call & schedule status" },
  { id: "call_scheduled", label: "Call Reminder", hint: "Warm reminder confirming scheduled callback time" },
  { id: "plans_roadmap", label: "Plans & Roadmap", hint: "Share 6-step publishing roadmap & plans (with or without prices)" },
  { id: "general", label: "General Follow-Up", hint: "Friendly general follow-up based on full context" },
  { id: "call_not_scheduled", label: "Call Not Scheduled", hint: "Notes no call scheduled yet + invites reply" },
  { id: "unreachable_phone", label: "Unreachable / Voicemail", hint: "Only if phone went to voicemail or dropped" },
];

export default function LeadContextEmailModal({
  leadId,
  isOpen,
  onClose,
  onSuccess,
}: LeadContextEmailModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [sending, setSending] = useState(false);
  const [togglingApproval, setTogglingApproval] = useState(false);

  const [preview, setPreview] = useState<any>(null);
  const [approvalRequired, setApprovalRequired] = useState<boolean>(true);
  const [mode, setMode] = useState<"auto" | LeadEmailScenario>("auto");
  const [includePrices, setIncludePrices] = useState<boolean>(true);
  const [selectedPlan, setSelectedPlan] = useState<"all" | "kickstarter" | "nationwide" | "global">("all");
  const [customInstruction, setCustomInstruction] = useState("");

  const [toEmail, setToEmail] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [advisorEmail, setAdvisorEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [activeScenario, setActiveScenario] = useState<LeadEmailScenario>("call_not_scheduled");

  const loadPreviewAndDraft = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    try {
      const res = await getLeadEmailContextPreviewAction(leadId);
      if (res.success) {
        setPreview(res);
        setApprovalRequired(res.emailHumanApprovalRequired !== false);
        const draft = res.existingDraft;
        const hasActiveDraft = Boolean(draft && draft.status !== "dismissed");
        setToEmail(
          (hasActiveDraft && draft?.recipientEmail) || res.recipientEmail || ""
        );
        setAdvisorEmail(
          (hasActiveDraft && draft?.advisorEmail) || res.advisorEmail || ""
        );
        setCcEmail(
          hasActiveDraft && draft?.ccEmail !== undefined
            ? draft.ccEmail
            : res.ccEmail || ""
        );

        if (draft && draft.subject && draft.body && draft.status !== "dismissed") {
          setSubject(draft.subject);
          setBody(draft.body);
          if (draft.scenario) setActiveScenario(draft.scenario);
        } else {
          // Immediately generate an AI context-based draft on open so the user always sees tailored copy
          const gen = await generateLeadContextEmailAction(leadId, { mode: "auto" });
          if (gen.success && gen.draft) {
            setSubject(gen.draft.subject || "");
            setBody(gen.draft.body || "");
            if (gen.draft.recipientEmail && !res.recipientEmail) {
              setToEmail(gen.draft.recipientEmail);
            }
            if (gen.draft.scenario) setActiveScenario(gen.draft.scenario);
          }
        }
      } else {
        toast.error(res.error || "Failed to load lead email data.");
      }
    } catch (err: any) {
      toast.error(err.message || "Error loading email composer.");
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    if (isOpen) {
      loadPreviewAndDraft();
    }
  }, [isOpen, loadPreviewAndDraft]);

  const handleGenerate = async (
    selectedMode: "auto" | LeadEmailScenario = mode,
    overrideIncludePrices: boolean = includePrices,
    overridePlan: "all" | "kickstarter" | "nationwide" | "global" = selectedPlan
  ) => {
    setGenerating(true);
    try {
      const res = await generateLeadContextEmailAction(leadId, {
        mode: selectedMode,
        includePrices: overrideIncludePrices,
        selectedPlan: overridePlan,
        customInstruction: customInstruction.trim() || undefined,
      });
      if (res.success && res.draft) {
        setSubject(res.draft.subject || "");
        setBody(res.draft.body || "");
        if (res.draft.recipientEmail && !toEmail) {
          setToEmail(res.draft.recipientEmail);
        }
        if (res.draft.scenario) setActiveScenario(res.draft.scenario);
        if (res.state) {
          setPreview((prev: any) => (prev ? { ...prev, state: res.state } : prev));
        }
        toast.success("Context email generated!");
      } else {
        toast.error(res.error || "Failed to generate email.");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to generate context email.");
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleApproval = async () => {
    const nextVal = !approvalRequired;
    setTogglingApproval(true);
    try {
      const res = await updateEmailApprovalSettingAction(nextVal);
      if (res.success) {
        setApprovalRequired(Boolean(res.emailHumanApprovalRequired));
        toast.success(
          res.emailHumanApprovalRequired
            ? "Human Approval turned ON (Drafts await approval)"
            : "Human Approval turned OFF (Michael can send directly)"
        );
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update setting.");
      }
    } finally {
      setTogglingApproval(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!subject.trim() || !body.trim()) {
      toast.error("Subject and email body cannot be empty.");
      return;
    }

    setSavingDraft(true);
    try {
      const res = await saveLeadEmailDraftAction({
        leadId,
        to: toEmail.trim(),
        subject: subject.trim(),
        body: body.trim(),
        advisorEmail: advisorEmail.trim() || undefined,
        cc: ccEmail.trim(),
        scenario: mode === "general" ? "general" : activeScenario,
      });

      if (res.success) {
        toast.success("Email draft edits saved!");
        if (onSuccess) onSuccess();
        router.refresh();
      } else {
        toast.error(res.error || "Failed to save draft.");
      }
    } catch (err: any) {
      toast.error(err.message || "Error saving draft.");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSend = async () => {
    if (!toEmail.trim() || !toEmail.includes("@")) {
      toast.error("Please enter a valid recipient email address.");
      return;
    }
    if (!subject.trim() || !body.trim()) {
      toast.error("Subject and email body are required.");
      return;
    }

    setSending(true);
    try {
      const resolvedScenario: LeadEmailScenario =
        mode === "general" ? "general" : activeScenario;

      const res = await sendLeadContextEmailAction({
        leadId,
        to: toEmail.trim(),
        recipientName: preview?.leadName || "Author",
        subject: subject.trim(),
        body: body.trim(),
        advisorEmail: advisorEmail || undefined,
        cc: ccEmail.trim() || undefined,
        scenario: resolvedScenario,
        callScheduledState: preview?.state?.callScheduledState,
        scheduledTimeText: preview?.state?.scheduledTimeText,
        sentBy: mode === "general" ? "manual_general" : "human_approved",
      });

      if (res.success) {
        toast.success(`Email sent to ${toEmail.trim()}!`);
        if (onSuccess) onSuccess();
        router.refresh();
        onClose();
      } else {
        toast.error(res.error || "Failed to send email.");
      }
    } catch (err: any) {
      toast.error(err.message || "Error sending email.");
    } finally {
      setSending(false);
    }
  };

  if (!isOpen) return null;

  const isCallScheduled = Boolean(preview?.state?.isCallScheduled);
  const isScheduledCallPast = Boolean(preview?.state?.isScheduledCallPast);
  const scheduledTimeText = preview?.state?.scheduledTimeText;
  const pastScheduledTimeText = preview?.state?.pastScheduledTimeText;
  const isUnreachable = Boolean(preview?.state?.isUnreachablePhone);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventClose={sending || savingDraft}
      size="xl"
      headerVariant="dark"
      icon={<Mail size={20} />}
      title="Context Email Generator & Direct Dispatch"
      subtitle={`${preview?.leadName || "Author"}${preview?.phoneNumber ? ` • ${preview.phoneNumber}` : ""}`}
      bodyClassName="flex flex-col overflow-hidden p-0"
      footerClassName="justify-between flex-wrap gap-3"
      footer={
        <>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={sending || savingDraft}
          >
            Cancel
          </Button>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="md"
              loading={savingDraft}
              loadingText="Saving..."
              leftIcon={<Save size={14} />}
              onClick={handleSaveDraft}
              disabled={loading || sending || !subject.trim() || !body.trim()}
              className="border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900"
            >
              Save Draft
            </Button>

            <Button
              variant="primary"
              size="md"
              loading={sending}
              loadingText="Sending Email..."
              leftIcon={<Send size={15} />}
              onClick={handleSend}
              disabled={loading || savingDraft || !toEmail.trim() || !subject.trim() || !body.trim()}
              className="px-6 shadow-md shadow-amber-500/25"
            >
              {approvalRequired ? "Approve & Send Email Now" : "Send Email Now"}
            </Button>
          </div>
        </>
      }
    >
      {/* Status & CRM Toggle Strip */}
      {!loading && preview && (
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {isCallScheduled ? (
              <Badge tone="success" icon={<Calendar size={12} />} className="py-1">
                Call Scheduled{scheduledTimeText ? `: ${scheduledTimeText}` : ""}
              </Badge>
            ) : isScheduledCallPast ? (
              <Badge tone="danger" icon={<AlertCircle size={12} />} className="py-1">
                Previous Slot Passed{pastScheduledTimeText ? `: ${pastScheduledTimeText}` : ""} — No Upcoming Call
              </Badge>
            ) : (
              <Badge tone="warning" icon={<Clock size={12} />} className="py-1">
                Call Not Scheduled
              </Badge>
            )}

            {isUnreachable && (
              <Badge tone="danger" icon={<PhoneOff size={12} />} className="py-1">
                Phone Unreachable / Voicemail Detected
              </Badge>
            )}

            {preview.lastEmailSentAt && (
              <Badge tone="info" icon={<CheckCircle2 size={12} />} className="py-1">
                Previously Emailed
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleApproval}
            disabled={togglingApproval}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border transition-colors cursor-pointer ${
              approvalRequired
                ? "bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100"
                : "bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200"
            }`}
            title="Toggle CRM Human Approval requirement for Michael's outgoing emails"
          >
            {approvalRequired ? <ShieldCheck size={13} /> : <Zap size={13} />}
            {approvalRequired
              ? "Human Approval: ON (CRM Review)"
              : "Human Approval: OFF (Michael Direct Send)"}
          </button>
        </div>
      )}

      {/* Body */}
      <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 size={28} className="animate-spin text-amber-600" />
              <p className="text-xs font-bold">Reading lead context &amp; crafting tailored email...</p>
            </div>
          ) : (
            <>
              {/* Context Mode Selector */}
              <div className="space-y-2">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Email Scenario / Tone
                </label>
                <div className="flex flex-wrap gap-2">
                  {SCENARIO_OPTIONS.map((opt) => {
                    const selected = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setMode(opt.id);
                          handleGenerate(opt.id, includePrices, selectedPlan);
                        }}
                        disabled={generating}
                        title={opt.hint}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          selected
                            ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Plans & Roadmap Options (With / Without Prices + Plan Scope) */}
                {mode === "plans_roadmap" && (
                  <div className="mt-2 p-3 rounded-2xl bg-amber-50/70 border border-amber-200/90 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-extrabold text-amber-950 mr-1">Pricing:</span>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => {
                          setIncludePrices(true);
                          handleGenerate("plans_roadmap", true, selectedPlan);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                          includePrices
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        With Prices
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => {
                          setIncludePrices(false);
                          handleGenerate("plans_roadmap", false, selectedPlan);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                          !includePrices
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Without Prices
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-extrabold text-amber-950 mr-1">Plans:</span>
                      {(
                        [
                          { id: "all", label: "All 3 Plans" },
                          { id: "kickstarter", label: "Kickstarter" },
                          { id: "nationwide", label: "Nationwide" },
                          { id: "global", label: "Global" },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={generating}
                          onClick={() => {
                            setSelectedPlan(p.id);
                            handleGenerate("plans_roadmap", includePrices, p.id);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                            selectedPlan === p.id
                              ? "bg-amber-600 text-white border-amber-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Instruction + Regenerate */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  placeholder="Optional custom note for AI (e.g. mention $999 nationwide plan or ask for alternative number)..."
                  className="flex-1 text-xs font-medium px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <Button
                  variant="secondary"
                  size="md"
                  loading={generating}
                  loadingText="Generating..."
                  leftIcon={<Sparkles size={14} />}
                  onClick={() => handleGenerate(mode)}
                  className="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 shrink-0"
                >
                  Generate with AI
                </Button>
              </div>

              {/* Recipient & Sender Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    From (Sending Email)
                  </label>
                  <input
                    type="email"
                    value={advisorEmail}
                    onChange={(e) => setAdvisorEmail(e.target.value)}
                    placeholder="alex@..."
                    className="w-full text-xs font-mono font-semibold px-3 py-2.5 bg-indigo-50/60 border border-indigo-200 rounded-xl text-indigo-950 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Recipient Email (To)
                  </label>
                  <input
                    type="email"
                    value={toEmail}
                    onChange={(e) => setToEmail(e.target.value)}
                    placeholder="author@example.com"
                    className="w-full text-xs font-semibold px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    CC Email (Optional)
                  </label>
                  <input
                    type="text"
                    value={ccEmail}
                    onChange={(e) => setCcEmail(e.target.value)}
                    placeholder="CC email"
                    className="w-full text-xs font-semibold px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Subject */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter email subject..."
                  className="w-full text-xs font-bold px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Message Body */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    Email Message Body (Editable before sending)
                  </label>
                </div>
                <textarea
                  rows={10}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write or generate the email body..."
                  className="w-full text-xs font-medium leading-relaxed p-3.5 bg-white border border-slate-300 rounded-2xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-y"
                />
              </div>
            </>
          )}
        </div>
    </Modal>
  );
}

