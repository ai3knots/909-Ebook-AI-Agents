import { getLeadById, getChatLogsForLeadAction } from "@/actions/lead.actions";
import { getEmailApprovalSettingAction } from "@/actions/followUpEmail.actions";
import connectDB from "@/lib/mongodb";
import CallLog from "@/models/CallLog";
import Link from "next/link";
import { ArrowLeft, Clock, BookOpen, Layers, Calendar, PhoneCall, MessageCircle } from "lucide-react";
import LeadEngagementHistory from "./LeadEngagementHistory";
import TriggerCallButton from "./TriggerCallButton";
import DeleteLeadButton from "../DeleteLeadButton";
import LeadStandingSelector from "@/components/leads/LeadStandingSelector";
import LeadStayOpenApprovalBanner from "@/components/leads/LeadStayOpenApprovalBanner";
import { diagnoseCallFailure } from "@/lib/telephonyDiagnostics";
import LeadHumanNotes from "./components/LeadHumanNotes";
import LeadAgentNotes from "./components/LeadAgentNotes";
import LeadEmailEditor from "./components/LeadEmailEditor";
import LeadEmailOutreachCard from "./LeadEmailOutreachCard";
import { formatCallbackDisplay } from "@/lib/callScheduleHelper";

export const dynamic = 'force-dynamic';

export default async function LeadDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const lead = await getLeadById(resolvedParams.id);

  if (!lead) {
    return (
      <div className="p-8 text-center text-slate-500">
        Lead not found. <Link href="/leads" className="text-blue-600 hover:underline">Go back to Leads</Link>
      </div>
    );
  }

  await connectDB();
  const [logs, chats, approvalSetting] = await Promise.all([
    CallLog.find({ leadId: lead._id }).sort({ createdAt: -1 }).lean(),
    getChatLogsForLeadAction(lead._id.toString()),
    getEmailApprovalSettingAction(),
  ]);
  
  // Transform ObjectId to string to pass to client component securely
  const serializedLogs = logs.map((l: any) => ({
    ...l,
    _id: l._id.toString(),
    leadId: l.leadId.toString(),
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  }));

  const serializedLead = JSON.parse(
    JSON.stringify({
      ...lead,
      _id: lead._id.toString(),
    })
  );

  const hasFollowUp = !!lead.preferredCallbackTime || lead.followUpStatus === 'callback_requested';
  const approvalCutoffMs = (lead as any).stayOpenApprovedAt
    ? new Date((lead as any).stayOpenApprovedAt).getTime()
    : 0;
  const failedLogsSinceApproval = serializedLogs.filter(
    (l: any) =>
      l.callStatus === "failed" &&
      (!approvalCutoffMs || new Date(l.createdAt).getTime() > approvalCutoffMs)
  );
  const hasConnectedCall = serializedLogs.some(
    (l: any) => l.callStatus === "completed" && Number(l.callDurationSecs || 0) > 15
  );
  const effectiveStanding = String((lead as any).leadStanding || "open").toLowerCase();
  const needsStayOpenApproval =
    effectiveStanding === "open" &&
    (Boolean((lead as any).stayOpenApprovalRequired) ||
      (failedLogsSinceApproval.length >= 5 && !hasConnectedCall));
  const latestFailedLog = failedLogsSinceApproval[0];
  const latestFailureDiag = latestFailedLog
    ? diagnoseCallFailure({
        errorReason: latestFailedLog.callErrorReason,
        callSummary: latestFailedLog.callSummary,
        callOutcome: latestFailedLog.callOutcome,
        sipCode: latestFailedLog.sipCode,
        dialDurationMs: latestFailedLog.dialDurationMs,
      })
    : null;

  return (
    <div className="max-w-[1300px] mx-auto space-y-6">
      <div className="mb-2 flex items-center justify-between gap-3 flex-wrap">
        <Link href="/leads" className="inline-flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-xl text-[0.85rem] font-bold text-slate-600 hover:bg-slate-50 transition-colors shadow-sm bg-white">
          <ArrowLeft size={16} />
          Back to All Leads
        </Link>
        <div className="flex items-center gap-2.5">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 px-3 py-1.5 flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Standing:
            </span>
            <LeadStandingSelector
              leadId={lead._id.toString()}
              initialStanding={(lead as any).leadStanding}
              size="md"
            />
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 flex items-center justify-center p-0.5">
            <DeleteLeadButton leadId={lead._id.toString()} />
          </div>
        </div>
      </div>

      {(lead as any).leadStanding === "dead" && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 text-xs font-bold text-rose-800">
          <span>
            This lead is marked <strong>Dead</strong> — all automated calls, retries, and follow-up emails are paused.
          </span>
        </div>
      )}

      {needsStayOpenApproval && (
        <LeadStayOpenApprovalBanner
          leadId={lead._id.toString()}
          failedAttempts={Math.max(failedLogsSinceApproval.length, Number((lead as any).callAttempts || 0), 5)}
          reason={(lead as any).stayOpenApprovalReason}
          topDiagnosisLabel={latestFailureDiag?.badgeLabel}
        />
      )}

      {/* Scheduled Follow-Up Alert Banner if requested */}
      {hasFollowUp && (
        <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Clock size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                  Callback Requested
                </span>
                <span className="text-sm font-extrabold text-slate-900">
                  {lead.preferredCallbackTime
                    ? formatCallbackDisplay(lead).combinedText
                    : "Time not specified"}
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium mt-1 line-clamp-2">
                {lead.followUpNotes || (lead.context ? lead.context.split("\n")[0] : "") || "Author requested follow-up discussion regarding their book."}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <TriggerCallButton leadId={lead._id.toString()} currentStatus={lead.callStatus} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.5fr] gap-6 items-start">
        
        {/* Left Column: Lead Info */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 flex flex-col min-h-0 relative">
          <div className="flex justify-between items-start mb-6 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-4">
              {lead.profilePic ? (
                <img
                  src={lead.profilePic}
                  alt={lead.firstName}
                  className="w-14 h-14 rounded-full object-cover ring-2 ring-amber-500/30 shadow-md shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center text-white font-black text-xl shadow-md shrink-0">
                  {(lead.firstName || "L").charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                  <span>{lead.firstName} {lead.lastName}</span>
                  {lead.socialUsername && (
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded-md">
                      @{lead.socialUsername}
                    </span>
                  )}
                </h1>
                <p className="text-[0.85rem] text-slate-500 font-medium mt-1">
                  Created on {new Date(lead.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at {new Date(lead.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
                </p>
              </div>
            </div>
            
            <span className={`px-3 py-1 rounded-full text-[0.75rem] font-bold capitalize ${
              lead.callStatus === 'completed' ? 'bg-emerald-50 text-emerald-600' :
              lead.callStatus === 'failed' ? 'bg-red-50 text-red-600' :
              ['initiating', 'in_progress', 'ringing'].includes(lead.callStatus) ? 'bg-amber-50 text-amber-600' :
              'bg-slate-100 text-slate-600'
            }`}>
              {lead.callStatus.replace('_', ' ')}
            </span>
          </div>

          <div className="space-y-5">
            <div>
              <p className="text-[0.8rem] font-bold text-slate-500 mb-1">Phone Number</p>
              <p className="text-[1.05rem] font-mono font-extrabold text-slate-900">{lead.phoneNumber}</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-[0.8rem] font-bold text-slate-500 mb-1">Email</p>
                <LeadEmailEditor leadId={lead._id.toString()} initialEmail={lead.email || ''} />
              </div>
              <div>
                <p className="text-[0.8rem] font-bold text-slate-500 mb-1">Company</p>
                <p className="text-[0.9rem] font-medium text-slate-700">{lead.company || '-'}</p>
              </div>
            </div>

            {/* Book Project Info */}
            {(lead.bookTopic || lead.writingStage) && (
              <div className="p-4 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-900">
                  <BookOpen size={14} className="text-amber-600" />
                  Author Book Details
                </div>
                {lead.bookTopic && (
                  <p className="text-xs text-slate-700 font-semibold">
                    <span className="text-slate-400 font-normal">Topic/Genre:</span> {lead.bookTopic}
                  </p>
                )}
                {lead.writingStage && (
                  <p className="text-xs text-slate-700 font-semibold capitalize">
                    <span className="text-slate-400 font-normal">Writing Stage:</span> {lead.writingStage.replace(/_/g, ' ')}
                  </p>
                )}
              </div>
            )}

            {/* Batch Info */}
            {lead.batchName && (
              <div>
                <p className="text-[0.8rem] font-bold text-slate-500 mb-1">Campaign Source</p>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold">
                  <Layers size={13} className="text-slate-500" />
                  {lead.batchName}
                </div>
              </div>
            )}

            {/* Conversational Channel Info if chat logs exist */}
            {chats && chats.length > 0 && chats[0] && (
              <div>
                <p className="text-[0.8rem] font-bold text-slate-500 mb-1">Chat Source</p>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-900 border border-amber-200/80 rounded-lg text-xs font-bold">
                  <MessageCircle size={13} className="text-amber-600" />
                  <span className="capitalize">
                    {chats[0]?.platform === "instagram"
                      ? "Instagram Direct"
                      : chats[0]?.platform === "messenger"
                      ? "Meta Messenger"
                      : "Website Live Chat"}
                  </span>
                  <span className="text-amber-600 font-normal">
                    ({chats.reduce((acc: number, c: any) => acc + (c?.messages?.length || 0), 0)} msgs)
                  </span>
                </div>
              </div>
            )}

            {/* Active Conversation Context */}
            <div>
              <p className="text-[0.8rem] font-bold text-slate-500 mb-2">Agent Context for Next Call</p>
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-[0.85rem] text-slate-700 font-medium leading-relaxed whitespace-pre-line max-h-72 overflow-y-auto">
                {lead.context || "No context notes provided. Agent will conduct general story discovery."}
              </div>
            </div>

            {/* Human Notes */}
            <LeadHumanNotes
              leadId={lead._id.toString()}
              initialNotes={(lead.humanNotes || []).map((n: any) => ({
                _id: n._id ? n._id.toString() : "",
                content: n.content,
                authorName: n.authorName || "Consultant",
                createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
              }))}
            />

            {/* Notes to Agent (Wired to Inbound, Outbound, Scheduled & Chat Agents) */}
            <LeadAgentNotes
              leadId={lead._id.toString()}
              initialNotes={(lead.agentNotes || []).map((n: any) => ({
                _id: n._id ? n._id.toString() : "",
                content: n.content,
                authorName: n.authorName || "Human Consultant",
                createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
              }))}
            />

            {/* Context-Based Email Generator & Direct Outreach */}
            <LeadEmailOutreachCard
              lead={serializedLead}
              initialApprovalRequired={approvalSetting.emailHumanApprovalRequired}
            />
          </div>
          
          {!hasFollowUp && (
            <div className="mt-8 pt-6 border-t border-slate-100">
              <TriggerCallButton leadId={lead._id.toString()} currentStatus={lead.callStatus} />
            </div>
          )}
        </div>

        {/* Right Column: Customer Journey & Engagement History */}
        <LeadEngagementHistory lead={serializedLead} logs={serializedLogs} chats={chats} />

      </div>
    </div>
  );
}
