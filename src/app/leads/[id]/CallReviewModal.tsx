"use client";

import { useState, useEffect } from "react";
import { 
  X, 
  Phone, 
  Loader2, 
  MessageSquare, 
  Sparkles, 
  Bot, 
  User, 
  ChevronDown, 
  ChevronUp, 
  BookOpen, 
  FileText,
  AlertCircle,
  CheckCircle2
} from "lucide-react";
import { 
  getLeadCallPreviewAction, 
  triggerManualCallWithVariablesAction 
} from "@/actions/lead.actions";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

interface CallReviewModalProps {
  leadId: string;
  isOpen: boolean;
  onClose: () => void;
  onCallSuccess?: () => void;
}

export default function CallReviewModal({
  leadId,
  isOpen,
  onClose,
  onCallSuccess,
}: CallReviewModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [dialing, setDialing] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Form state for editable dynamic variables
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [showFullTranscript, setShowFullTranscript] = useState(false);
  const [showRawVariables, setShowRawVariables] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string>('');
  const [selectedPhoneNumberId, setSelectedPhoneNumberId] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    getLeadCallPreviewAction(leadId)
      .then((res) => {
        if (!isMounted) return;
        if (!res.success || !res.lead) {
          setError((!res.success ? res.error : undefined) || "Failed to load call preview data");
          return;
        }
        setPreviewData(res);
        setVariables(res.dynamicVariables || {});
        if (res.agent?.id) setSelectedAgentId(res.agent.id);
        if (res.agent?.phoneNumberId) setSelectedPhoneNumberId(res.agent.phoneNumberId);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("Preview fetch error:", err);
        setError(err.message || "Could not retrieve lead context from database");
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, leadId]);

  if (!isOpen) return null;

  const handleVariableChange = (key: string, value: string) => {
    setVariables((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleConfirmAndDial = async () => {
    try {
      setDialing(true);

      const result = await triggerManualCallWithVariablesAction({
        leadId,
        agentId: selectedAgentId || previewData?.agent?.id,
        agentPhoneNumberId: selectedPhoneNumberId || previewData?.agent?.phoneNumberId,
        dynamicVariablesOverrides: variables,
      });

      if (!result.success) {
        throw new Error(result.error || "Failed to trigger outbound call");
      }

      toast.success(result.message || "Outbound call dialed successfully!");
      onClose();
      if (onCallSuccess) {
        onCallSuccess();
      }
      router.refresh();
    } catch (err: any) {
      console.error("Dialing error:", err);
      toast.error(err.message || "Failed to dial lead. Please check network/cooldown.");
    } finally {
      setDialing(false);
    }
  };

  const chatMessages = previewData?.chatLog?.messages || [];
  const hasChatLog = !!previewData?.chatLog && chatMessages.length > 0;
  const callScenario: string = previewData?.callScenario || (hasChatLog ? "live_chat" : "crm_direct");

  const scenarioBadge = (() => {
    switch (callScenario) {
      case "signup_form_only":
        return {
          label: "Website Sign Up — Form Only (No Prior Chat)",
          desc: "Opening greeting is tailored for a website form submission and will NOT reference a prior chat.",
          cls: "bg-blue-50 border-blue-200 text-blue-900",
          pillCls: "bg-blue-100 text-blue-800 border-blue-200",
        };
      case "signup_with_chat":
        return {
          label: "Website Sign Up + Prior Live Chat",
          desc: "Full chat transcript and website form inquiry are automatically merged into context & greeting.",
          cls: "bg-emerald-50 border-emerald-200 text-emerald-900",
          pillCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
        };
      case "dropped_redial":
        return {
          label: "Dropped Call Redial",
          desc: "Opening greeting acknowledges the earlier disconnected call naturally.",
          cls: "bg-amber-50 border-amber-200 text-amber-900",
          pillCls: "bg-amber-100 text-amber-800 border-amber-200",
        };
      case "crm_direct":
        return {
          label: "Direct CRM Lead (No Prior Chat)",
          desc: "Opening greeting uses whatever lead details are available without mentioning a prior chat.",
          cls: "bg-slate-50 border-slate-200 text-slate-900",
          pillCls: "bg-slate-200/80 text-slate-800 border-slate-300",
        };
      default:
        return {
          label: hasChatLog ? "Live Chat Handoff" : "Outbound Consultation Call",
          desc: "Opening greeting continues directly from the linked conversation history.",
          cls: "bg-amber-50/70 border-amber-200 text-amber-900",
          pillCls: "bg-amber-100 text-amber-800 border-amber-200",
        };
    }
  })();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-3xl max-h-[90vh] bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        role="dialog"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
              <Phone size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900">
                  Outbound Voice Call Dispatch
                </h2>
                <span className="text-[0.65rem] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Direct Dial
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Review agent configuration, chat conversation from database & dynamic variables
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={dialing}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-slate-900">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 size={32} className="animate-spin text-amber-500" />
              <p className="text-sm font-semibold">Retrieving lead conversation & agent context...</p>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-700">
              <AlertCircle size={20} className="shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm">Failed to load call context</p>
                <p className="text-xs mt-0.5">{error}</p>
              </div>
            </div>
          ) : (
            <>
              {/* Agent & Caller Info Banner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label htmlFor="agent-selector-modal" className="text-[0.7rem] uppercase tracking-wider font-extrabold text-slate-500 block mb-1">
                      Selected Voice Agent
                    </label>
                    {previewData?.availableAgents && previewData.availableAgents.length > 0 ? (
                      <select
                        id="agent-selector-modal"
                        value={selectedAgentId}
                        onChange={(e) => setSelectedAgentId(e.target.value)}
                        disabled={dialing}
                        className="w-full text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-xs"
                      >
                        {previewData.availableAgents.map((ag: any) => (
                          <option key={ag.id} value={ag.id}>
                            {ag.name || ag.id}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="text-xs font-extrabold text-slate-900">{previewData?.agent?.name || "AI Voice Agent (Chat-to-Call)"}</p>
                    )}
                    <p className="text-[0.68rem] text-slate-500 font-mono truncate mt-1">
                      ID: {selectedAgentId || previewData?.agent?.id}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 sm:border-l sm:border-slate-200 sm:pl-4">
                  <div className="w-9 h-9 rounded-lg bg-orange-500/10 border border-orange-300 text-orange-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Phone size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[0.7rem] uppercase tracking-wider font-extrabold text-slate-500 mb-1">
                      Dialing Target & Caller ID
                    </p>
                    <p className="text-xs font-black text-slate-900">{variables.author_phone || previewData?.lead?.phoneNumber}</p>
                    {previewData?.availablePhoneNumbers && previewData.availablePhoneNumbers.length > 1 ? (
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="text-[0.68rem] text-slate-500">From:</span>
                        <select
                          value={selectedPhoneNumberId}
                          onChange={(e) => setSelectedPhoneNumberId(e.target.value)}
                          disabled={dialing}
                          className="text-[0.7rem] text-slate-700 font-semibold bg-white border border-slate-300 rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
                        >
                          {previewData.availablePhoneNumbers.map((ph: any) => (
                            <option key={ph.id} value={ph.id}>
                              {ph.phoneNumber} ({ph.label || "Line"})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <p className="text-[0.7rem] text-slate-500 font-medium mt-1">
                        Caller ID: {previewData?.agent?.phoneNumber || "+1 (972) 961-2852"}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Detected Call Scenario Banner */}
              <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${scenarioBadge.cls}`}>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[0.68rem] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${scenarioBadge.pillCls}`}>
                      {scenarioBadge.label}
                    </span>
                    {variables.lead_origin_type && (
                      <code className="text-[0.65rem] font-mono opacity-75">
                        {variables.lead_origin_type}
                      </code>
                    )}
                  </div>
                  <p className="text-xs font-medium mt-1 opacity-90">{scenarioBadge.desc}</p>
                </div>
              </div>

              {/* Chat Conversation from Database */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MessageSquare size={16} className="text-amber-600" />
                    <span className="text-xs font-black text-slate-900">
                      Last Conversation in Database
                    </span>
                    {hasChatLog ? (
                      <span className="text-[0.7rem] font-bold px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md">
                        {previewData.chatLog.platform?.toUpperCase() || "WEB"} • {previewData.chatLog.messageCount} Turns
                      </span>
                    ) : (
                      <span className="text-[0.7rem] font-bold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">
                        Direct CRM Lead
                      </span>
                    )}
                  </div>

                  {hasChatLog && (
                    <button
                      type="button"
                      onClick={() => setShowFullTranscript(!showFullTranscript)}
                      className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {showFullTranscript ? (
                        <>Hide Transcript <ChevronUp size={14} /></>
                      ) : (
                        <>Show Transcript <ChevronDown size={14} /></>
                      )}
                    </button>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  {/* Last User Message Callout */}
                  {variables.last_user_message && (
                    <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg">
                      <p className="text-[0.7rem] font-extrabold uppercase tracking-wider text-amber-900 mb-0.5">
                        Author's Last Message in Chat:
                      </p>
                      <p className="text-xs text-slate-900 font-bold italic">
                        "{variables.last_user_message}"
                      </p>
                    </div>
                  )}

                  {/* Summary */}
                  <div>
                    <p className="text-[0.7rem] font-bold text-slate-600 mb-1">Conversation Summary:</p>
                    <p className="text-xs text-slate-900 font-medium leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {variables.chat_summary || (previewData?.lead?.context ? previewData.lead.context.split("\n")[0] : "") || "Lead created without prior chat interaction."}
                    </p>
                  </div>

                  {/* Expandable Chat Dialogue */}
                  {showFullTranscript && hasChatLog && (
                    <div className="mt-3 pt-3 border-t border-slate-200 space-y-2 max-h-56 overflow-y-auto pr-1">
                      <p className="text-[0.7rem] font-extrabold uppercase text-slate-500 mb-2">Full Chat Dialogue</p>
                      {chatMessages.map((msg: any, i: number) => {
                        const isUser = msg.role === "user";
                        return (
                          <div 
                            key={i} 
                            className={`flex gap-2 text-xs ${isUser ? "justify-start" : "justify-end"}`}
                          >
                            <div className={`max-w-[80%] p-2.5 rounded-xl ${
                              isUser 
                                ? "bg-slate-100 text-slate-900 font-medium rounded-tl-none border border-slate-200" 
                                : "bg-amber-600 text-white font-medium rounded-tr-none shadow-sm"
                            }`}>
                              <span className="block text-[0.65rem] opacity-80 font-bold mb-0.5">
                                {isUser ? previewData.lead.firstName || "Author" : "AI Advisor"}
                              </span>
                              {msg.content}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Dynamic Variables for ElevenLabs (Editable) */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Sparkles size={16} className="text-amber-600" />
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                      Dynamic Variables (Passed to ElevenLabs)
                    </h3>
                  </div>
                  <span className="text-[0.7rem] text-slate-500 font-medium">Editable before dialing</span>
                </div>

                {/* Opening Greeting */}
                <div>
                  <label className="block text-xs font-black text-slate-900 mb-1">
                    Advisor's Opening Spoken Greeting (<code className="text-amber-700 font-mono">opening_greeting</code>)
                  </label>
                  <textarea
                    rows={2}
                    value={variables.opening_greeting || ""}
                    onChange={(e) => handleVariableChange("opening_greeting", e.target.value)}
                    className="w-full text-xs font-semibold p-3 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 resize-none transition-all leading-relaxed shadow-xs"
                    placeholder="The first phrase the advisor will say when the lead picks up the phone..."
                  />
                </div>

                {/* Agent Call Objective / Context */}
                <div>
                  <label className="block text-xs font-black text-slate-900 mb-1">
                    Call Context & Full Conversation (<code className="text-amber-700 font-mono">context</code>)
                  </label>
                  <textarea
                    rows={5}
                    value={variables.context || ""}
                    onChange={(e) => handleVariableChange("context", e.target.value)}
                    className="w-full text-xs font-semibold p-3 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 resize-y transition-all leading-relaxed shadow-xs"
                    placeholder="Specific notes and full live chat conversation the AI voice agent should address on this call..."
                  />
                </div>

                {/* 2-Column Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Author Name (<code className="text-amber-700 font-mono">author_name</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.author_name || ""}
                      onChange={(e) => handleVariableChange("author_name", e.target.value)}
                      className="w-full text-xs font-semibold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Phone Number (<code className="text-amber-700 font-mono">author_phone</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.author_phone || ""}
                      onChange={(e) => handleVariableChange("author_phone", e.target.value)}
                      className="w-full text-xs font-mono font-bold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Book Topic / Genre (<code className="text-amber-700 font-mono">book_topic</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.book_topic || ""}
                      onChange={(e) => handleVariableChange("book_topic", e.target.value)}
                      className="w-full text-xs font-semibold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Writing Stage (<code className="text-amber-700 font-mono">writing_stage</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.writing_stage || ""}
                      onChange={(e) => handleVariableChange("writing_stage", e.target.value)}
                      className="w-full text-xs font-semibold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Recommended Package (<code className="text-amber-700 font-mono">recommended_package</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.recommended_package || ""}
                      onChange={(e) => handleVariableChange("recommended_package", e.target.value)}
                      className="w-full text-xs font-semibold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-900 mb-1">
                      Author Email (<code className="text-amber-700 font-mono">author_email</code>)
                    </label>
                    <input
                      type="text"
                      value={variables.author_email || ""}
                      onChange={(e) => handleVariableChange("author_email", e.target.value)}
                      className="w-full text-xs font-semibold p-2.5 text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-amber-500 focus:bg-white focus:text-slate-900 shadow-xs"
                    />
                  </div>
                </div>

                {/* Raw Variables Inspector */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowRawVariables(!showRawVariables)}
                    className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <FileText size={14} />
                    {showRawVariables ? "Hide All Raw Variables" : "Inspect All Raw Dynamic Variables (JSON)"}
                    {showRawVariables ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>

                  {showRawVariables && (
                    <pre className="mt-2 p-3 bg-slate-900 text-slate-100 rounded-xl text-[0.7rem] font-mono overflow-x-auto max-h-48 border border-slate-800 shadow-inner">
                      {JSON.stringify(variables, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200/80 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            disabled={dialing}
            className="px-4 py-2.5 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold hover:bg-white transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleConfirmAndDial}
            disabled={dialing || loading || !!error}
            className="px-6 py-2.5 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl text-xs font-extrabold flex items-center gap-2 shadow-[0_4px_14px_0_rgba(245,158,11,0.35)] hover:shadow-[0_6px_20px_rgba(245,158,11,0.45)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {dialing ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Dialing with {previewData?.availableAgents?.find((a: any) => a.id === selectedAgentId)?.name?.split(' ')[0] || 'AI Agent'}...
              </>
            ) : (
              <>
                <Phone size={16} />
                Confirm & Dial Now with {previewData?.availableAgents?.find((a: any) => a.id === selectedAgentId)?.name?.split(' ')[0] || 'AI Agent'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
