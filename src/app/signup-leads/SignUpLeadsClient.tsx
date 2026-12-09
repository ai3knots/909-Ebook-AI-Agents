"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  UserCheck,
  Phone,
  Mail,
  MessageSquare,
  Search,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  X,
  RefreshCw,
  ExternalLink,
  Loader2,
  Sparkles,
  Calendar,
} from "lucide-react";
import CallReviewModal from "@/app/leads/[id]/CallReviewModal";
import DeleteLeadButton from "@/app/leads/DeleteLeadButton";
import { formatCallbackDisplay } from "@/lib/callScheduleHelper";
import { PpcOriginBadge } from "@/components/ui";
import SignupRecoveryPanel, { type SignupPpcStats } from "./SignupRecoveryPanel";

interface Props {
  initialLeads: any[];
  ppcStats: SignupPpcStats;
}

export default function SignUpLeadsClient({ initialLeads, ppcStats }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "completed" | "scheduled"
  >("all");
  const [callingLeadId, setCallingLeadId] = useState<string | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);
  const [expandedMessageLead, setExpandedMessageLead] = useState<any | null>(null);

  const stats = useMemo(() => {
    const total = initialLeads.length;
    const pending = initialLeads.filter((l) => l.callStatus === "pending").length;
    const completed = initialLeads.filter((l) => l.callStatus === "completed").length;
    const scheduled = initialLeads.filter(
      (l) => Boolean(l.preferredCallbackTime) || l.followUpStatus === "callback_requested"
    ).length;
    return { total, pending, completed, scheduled };
  }, [initialLeads]);

  const filteredLeads = useMemo(() => {
    return initialLeads.filter((l) => {
      if (statusFilter === "pending" && l.callStatus !== "pending") return false;
      if (statusFilter === "completed" && l.callStatus !== "completed") return false;
      if (
        statusFilter === "scheduled" &&
        !l.preferredCallbackTime &&
        l.followUpStatus !== "callback_requested"
      ) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const fullName = `${l.firstName || ""} ${l.lastName || ""}`.toLowerCase();
        const phone = (l.phoneNumber || "").toLowerCase();
        const email = (l.email || "").toLowerCase();
        const msg = (l.signupMetadata?.message || l.context || "").toLowerCase();
        return (
          fullName.includes(q) ||
          phone.includes(q) ||
          email.includes(q) ||
          msg.includes(q)
        );
      }

      return true;
    });
  }, [initialLeads, statusFilter, search]);

  const apiEndpointUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/leads/signup`
      : "/api/leads/signup";

  const sampleFetchSnippet = `// Submit "Send Us a Message" form to CRM Sign Up Leads
const response = await fetch("${apiEndpointUrl}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    fullName: form.fullName.value,
    phoneNumber: form.phoneNumber.value, // e.g. "+923001234567" or "+15402904035"
    email: form.email.value,
    message: form.message.value,
    consent: form.consentCheckbox.checked, // SMS / Email opt-in
    formName: "Contact Us - Send Us a Message",
    pageUrl: window.location.href,
    widgetMode: window.__MPH_WIDGET_MODE__ // set by widget-controller.js: "ai" = Bot PPC, "human" = Human PPC
  })
});
const result = await response.json();`;

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard!`);
  };

  return (
    <div className="space-y-6 mt-4">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="p-2 rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
              <UserCheck size={20} />
            </span>
            <span className="text-xs font-extrabold text-amber-600 uppercase tracking-widest">
              Website Form Submissions
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Sign Up Leads
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 font-medium mt-1">
            Authors &amp; prospects submitted directly from your website contact/sign-up forms. Review messages and place AI voice calls directly.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <Link
            href="/leads/create?origin=signup_form"
            className="px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shadow-xs"
          >
            + Add Sign Up Lead
          </Link>

          <button
            type="button"
            onClick={() => router.refresh()}
            className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw size={15} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setShowApiModal(true)}
            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-[0_4px_12px_rgba(245,158,11,0.3)] transition-all cursor-pointer"
          >
            <Code2 size={16} />
            Form API &amp; Integration Code
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
          <span className="text-xs font-bold text-slate-500">Total Sign Ups</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-amber-200 shadow-xs bg-amber-50/30">
          <span className="text-xs font-bold text-amber-700">Pending Call</span>
          <p className="text-2xl font-black text-amber-900 mt-1">{stats.pending}</p>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-xs bg-emerald-50/20">
          <span className="text-xs font-bold text-emerald-700">Called / Completed</span>
          <p className="text-2xl font-black text-emerald-900 mt-1">{stats.completed}</p>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-indigo-200 shadow-xs bg-indigo-50/20">
          <span className="text-xs font-bold text-indigo-700">Scheduled Callbacks</span>
          <p className="text-2xl font-black text-indigo-900 mt-1">{stats.scheduled}</p>
        </div>
      </div>

      <SignupRecoveryPanel stats={ppcStats} />

      {/* Main Table Card */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Toolbar */}
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
            {[
              { id: "all", label: `All (${stats.total})` },
              { id: "pending", label: `Pending Call (${stats.pending})` },
              { id: "completed", label: `Called (${stats.completed})` },
              { id: "scheduled", label: `Scheduled (${stats.scheduled})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, message..."
              className="pl-9 pr-4 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 w-full sm:w-72 transition-all"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead className="bg-slate-50 text-slate-500 text-[0.75rem] font-bold uppercase tracking-[0.05em]">
              <tr>
                <th className="px-5 py-3.5 border-b border-slate-200">Author / Contact</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Phone Number</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Submitted Message</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Consent &amp; Date</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Call Status</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Actions</th>
              </tr>
            </thead>
            <tbody className="text-[0.88rem] text-slate-700">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-16 text-center text-slate-500">
                    <UserCheck size={28} className="text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-700">No Sign Up Leads Found</p>
                    <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                      Leads submitted via <span className="font-mono">POST /api/leads/signup</span> will appear here automatically with 1-click AI Voice Call support.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead: any, index: number) => {
                  const isCallActive = ["initiating", "in_progress", "ringing"].includes(
                    lead.callStatus
                  );
                  const messageText = lead.signupMetadata?.message || lead.context || "";
                  const hasConsent = Boolean(lead.signupMetadata?.consentAccepted);
                  const hasFollowUp =
                    Boolean(lead.preferredCallbackTime) ||
                    lead.followUpStatus === "callback_requested";
                  const cbDisplay = hasFollowUp ? formatCallbackDisplay(lead) : null;
                  const borderClass =
                    index === filteredLeads.length - 1 ? "border-none" : "border-b border-slate-200";

                  return (
                    <tr key={lead._id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Name & Email */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white text-xs font-black shadow-xs shrink-0">
                            {(lead.firstName || "A").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate max-w-[180px]">
                              {lead.firstName} {lead.lastName}
                            </p>
                            {lead.email ? (
                              <p className="text-xs text-slate-500 font-medium truncate max-w-[190px] flex items-center gap-1">
                                <Mail size={11} className="text-slate-400 shrink-0" />
                                {lead.email}
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-400 italic">No email provided</p>
                            )}
                            <div className="mt-1">
                              {lead.hasPriorChat ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <MessageSquare size={10} />
                                  Form + Live Chat ({lead.priorChatTurns} msgs)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  Form Only
                                </span>
                              )}
                              <PpcOriginBadge origin={lead.ppcOrigin} className="ml-1" />
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Phone */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md">
                          {lead.phoneNumber}
                        </span>
                      </td>

                      {/* Message */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <div className="max-w-[260px]">
                          {messageText ? (
                            <button
                              type="button"
                              onClick={() => setExpandedMessageLead(lead)}
                              className="text-left group cursor-pointer"
                            >
                              <p className="text-xs text-slate-700 font-medium line-clamp-2 group-hover:text-amber-700 transition-colors">
                                {messageText}
                              </p>
                              {messageText.length > 70 && (
                                <span className="text-[10px] font-bold text-amber-600">
                                  Read full message
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400 italic">No message</span>
                          )}
                        </div>
                      </td>

                      {/* Consent & Date */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <div className="space-y-1">
                          {hasConsent ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 size={10} /> SMS/Email Consent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500">
                              No Consent Checked
                            </span>
                          )}
                          <p
                            suppressHydrationWarning
                            className="text-[11px] text-slate-400 font-medium"
                          >
                            {lead.createdAt
                              ? new Date(lead.createdAt).toLocaleString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })
                              : ""}
                          </p>
                        </div>
                      </td>

                      {/* Call Status */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <div className="space-y-1">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[0.72rem] font-extrabold capitalize inline-block ${
                              lead.callStatus === "completed"
                                ? "bg-emerald-50 text-emerald-600 border border-emerald-200/60"
                                : lead.callStatus === "failed"
                                ? "bg-red-50 text-red-600 border border-red-200/60"
                                : isCallActive
                                ? "bg-amber-50 text-amber-600 border border-amber-200/60 animate-pulse"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {(lead.callStatus || "pending").replace("_", " ")}
                          </span>
                          {cbDisplay?.hasSchedule && (
                            <div className="text-[10px] font-bold text-amber-700 flex items-center gap-1">
                              <Clock size={10} />
                              {cbDisplay.combinedText}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Actions: Call + View History + Delete */}
                      <td className={`px-5 py-4 ${borderClass}`}>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isCallActive}
                            onClick={() => setCallingLeadId(lead._id)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 text-white rounded-xl text-xs font-extrabold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                            title="Review context & trigger AI Voice Call"
                          >
                            {isCallActive ? (
                              <>
                                <Loader2 size={13} className="animate-spin" />
                                Calling...
                              </>
                            ) : (
                              <>
                                <Phone size={13} />
                                {lead.callAttempts > 0 ? "Retry Call" : "Call Lead"}
                              </>
                            )}
                          </button>

                          <Link
                            href={`/leads/${lead._id}`}
                            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-slate-50 hover:border-slate-300 transition-colors shadow-2xs"
                          >
                            View History
                          </Link>

                          <DeleteLeadButton leadId={lead._id} />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Call Review Modal (exact same AI Call Review workflow as All Leads) */}
      {callingLeadId && (
        <CallReviewModal
          leadId={callingLeadId}
          isOpen={Boolean(callingLeadId)}
          onClose={() => setCallingLeadId(null)}
          onCallSuccess={() => {
            setCallingLeadId(null);
            router.refresh();
          }}
        />
      )}

      {/* Full Message Viewer Modal */}
      {expandedMessageLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {expandedMessageLead.firstName} {expandedMessageLead.lastName}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {expandedMessageLead.phoneNumber}{" "}
                  {expandedMessageLead.email ? `• ${expandedMessageLead.email}` : ""}
                </p>
              </div>
              <button
                onClick={() => setExpandedMessageLead(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Submitted Form Message
                </span>
                <div className="mt-1.5 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium leading-relaxed whitespace-pre-line">
                  {expandedMessageLead.signupMetadata?.message ||
                    expandedMessageLead.context ||
                    "No message provided."}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedMessageLead(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = expandedMessageLead._id;
                    setExpandedMessageLead(null);
                    setCallingLeadId(id);
                  }}
                  className="px-4 py-2 text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Phone size={13} />
                  Call Lead Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* API & Form Integration Modal */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-100 text-amber-700">
                  <Code2 size={18} />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Sign Up Lead Public API Integration
                  </h3>
                  <p className="text-xs text-slate-500">
                    Connect your website &quot;Send Us a Message&quot; form directly to this tab
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowApiModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-700">
                    Endpoint URL (<span className="font-mono text-emerald-700">POST</span>)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(apiEndpointUrl, "Endpoint URL")}
                    className="text-xs font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy size={12} /> Copy URL
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-slate-900 text-amber-300 font-mono text-xs break-all">
                  POST {apiEndpointUrl}
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-700 mb-1.5">
                  Authorized Website Origins (Strict CORS Lock)
                </span>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-medium space-y-1">
                  <p className="font-bold">Only submissions from authorized hosts are accepted:</p>
                  <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200">
                      marketingandpublishinghousellc.com
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200">
                      www.marketingandpublishinghousellc.com
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200">
                      ai.marketingandpublishinghousellc.com
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200">
                      thebestdevsolutions.space
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-slate-700">
                    JavaScript Form Submit Snippet
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(sampleFetchSnippet, "Form snippet")}
                    className="text-xs font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy size={12} /> Copy Code
                  </button>
                </div>
                <pre className="p-4 rounded-2xl bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                  {sampleFetchSnippet}
                </pre>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowApiModal(false)}
                className="px-5 py-2 text-xs font-extrabold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

