import connectDB from "@/lib/mongodb";
import Lead from "@/models/Lead";
import ChatLog from "@/models/ChatLog";
import "@/models/Lead";
import { sanitizeChatLogs } from "@/lib/serialize";
import { getCurrentAgentId, getSelectedPhoneNumber, fetchPhoneNumbers } from "@/actions/agent.actions";
import { getEmmaChannelStatus } from "@/actions/chat.actions";
import { clearDatabaseAction } from "@/actions/admin.actions";
import { getWidgetControllerConfig } from "@/services/widget/widgetController.service";
import CleanDbClientButton from "@/components/CleanDbClientButton";
import DashboardChatFeed from "@/components/DashboardChatFeed";
import WidgetModeSwitch from "@/components/widget/WidgetModeSwitch";
import Link from "next/link";
import {
  MessageCircle,
  PhoneCall,
  BotOff,
  Users,
  Plus,
  ArrowRight,
  Sparkles,
  PhoneForwarded,
} from "lucide-react";
import { getActiveBrand } from "@/lib/activeBrand";
import { brandFilter } from "@/lib/shared/brandFilter";

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  await connectDB();
  // Workspace scope: this dashboard only counts the active brand's leads and chats.
  const scope = brandFilter(await getActiveBrand());

  const [
    totalLeads,
    completedCalls,
    inProgressCalls,
    pendingCalls,
    recentLeadsRaw,
    totalChats,
    humanTakeoverChats,
    callsTriggeredChats,
    recentChatsRaw,
    agentIdRaw,
    agentPhoneNumberId,
    phoneNumbers,
    emmaStatus,
    widgetConfig,
  ] = await Promise.all([
    Lead.countDocuments(scope),
    Lead.countDocuments({ ...scope, callStatus: { $in: ["completed", "failed"] } }),
    Lead.countDocuments({ ...scope, callStatus: { $in: ["initiating", "in_progress", "ringing"] } }),
    Lead.countDocuments({ ...scope, callStatus: "pending" }),
    Lead.find(scope).sort({ createdAt: -1 }).limit(5).lean(),
    ChatLog.countDocuments(scope),
    ChatLog.countDocuments({ ...scope, agentEnabled: false }),
    ChatLog.countDocuments({ ...scope, chatOutcome: { $regex: /call/i } }),
    ChatLog.find(scope).sort({ updatedAt: -1 }).limit(10).populate("leadId").lean(),
    getCurrentAgentId(),
    getSelectedPhoneNumber(),
    fetchPhoneNumbers(),
    getEmmaChannelStatus(),
    getWidgetControllerConfig(),
  ]);

  const agentId = agentIdRaw || "Not set";
  const matchedPhone = phoneNumbers?.find((p: any) => p.phone_number_id === agentPhoneNumberId);
  const displayPhoneNumber = matchedPhone?.phone_number || agentPhoneNumberId;
  const recentChats = sanitizeChatLogs(recentChatsRaw);
  const recentLeads = JSON.parse(JSON.stringify(recentLeadsRaw));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* ------------------------------------------------------------- */}
      {/* 1. Chat-First + Voice Calls KPI Grid (2x2 on Mobile, 4-col Desktop) */}
      {/* ------------------------------------------------------------- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {/* Card 1: Active Conversations */}
        <div className="bg-white p-3.5 sm:p-5 lg:p-6 rounded-2xl shadow-xs border border-slate-200/90 flex items-center justify-between hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
          <div className="min-w-0">
            <p className="text-[0.7rem] sm:text-[0.8rem] font-semibold text-slate-500 uppercase tracking-[0.05em] truncate">
              Conversations
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5 sm:mt-1">
              {totalChats}
            </p>
            <p className="text-[11px] text-indigo-600 font-medium truncate mt-0.5">
              Messenger, IG & Web
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center flex-shrink-0 ml-1.5 sm:ml-2">
            <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 2: Human Takeovers */}
        <div className="bg-white p-3.5 sm:p-5 lg:p-6 rounded-2xl shadow-xs border border-slate-200/90 flex items-center justify-between hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
          <div className="min-w-0">
            <p className="text-[0.7rem] sm:text-[0.8rem] font-semibold text-slate-500 uppercase tracking-[0.05em] truncate">
              Human Takeover
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-rose-700 mt-0.5 sm:mt-1">
              {humanTakeoverChats}
            </p>
            <p className="text-[11px] text-rose-600 font-medium truncate mt-0.5">
              Needs Team Reply
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center flex-shrink-0 ml-1.5 sm:ml-2">
            <BotOff className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 3: Calls Triggered from Chat & Voice Calls */}
        <div className="bg-white p-3.5 sm:p-5 lg:p-6 rounded-2xl shadow-xs border border-slate-200/90 flex items-center justify-between hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
          <div className="min-w-0">
            <p className="text-[0.7rem] sm:text-[0.8rem] font-semibold text-slate-500 uppercase tracking-[0.05em] truncate">
              Calls Triggered
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 mt-0.5 sm:mt-1">
              {callsTriggeredChats || completedCalls}
            </p>
            <p className="text-[11px] text-emerald-600 font-medium truncate mt-0.5">
              {completedCalls} Completed Calls
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center flex-shrink-0 ml-1.5 sm:ml-2">
            <PhoneCall className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 4: Total CRM Leads & Queue */}
        <div className="bg-white p-3.5 sm:p-5 lg:p-6 rounded-2xl shadow-xs border border-slate-200/90 flex items-center justify-between hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
          <div className="min-w-0">
            <p className="text-[0.7rem] sm:text-[0.8rem] font-semibold text-slate-500 uppercase tracking-[0.05em] truncate">
              Total Leads
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5 sm:mt-1">
              {totalLeads}
            </p>
            <p className="text-[11px] text-amber-600 font-medium truncate mt-0.5">
              {pendingCalls} Pending Calls
            </p>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center flex-shrink-0 ml-1.5 sm:ml-2">
            <Users className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. Autonomous Chat-to-Call & Voice Agent Live Banner           */}
      {/* ------------------------------------------------------------- */}
      <div className="rounded-2xl bg-gradient-to-br from-[#090D14] via-[#141B26] to-[#090D14] p-4 sm:p-6 lg:p-7 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 sm:gap-5 border border-amber-500/25 shadow-md">
        <div className="max-w-[650px]">
          {/* Channel Health Status */}
          <div className="flex flex-wrap items-center gap-2 mb-2.5">
            <div className="inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 rounded-full text-[10px] font-bold text-emerald-300">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
              VOICE AGENT LIVE
            </div>

            <div className="inline-flex items-center gap-1.5 bg-white/5 border border-slate-700/80 px-2.5 py-1 rounded-full text-[10px] font-medium text-slate-300">
              <span className={`w-1.5 h-1.5 rounded-full ${emmaStatus.messengerEnabled ? 'bg-blue-400' : 'bg-slate-500'}`}></span>
              Messenger {emmaStatus.messengerEnabled ? 'Active' : 'Paused'}
            </div>

            <div className="inline-flex items-center gap-1.5 bg-white/5 border border-slate-700/80 px-2.5 py-1 rounded-full text-[10px] font-medium text-slate-300">
              <span className={`w-1.5 h-1.5 rounded-full ${emmaStatus.instagramEnabled ? 'bg-fuchsia-400' : 'bg-slate-500'}`}></span>
              Instagram {emmaStatus.instagramEnabled ? 'Active' : 'Paused'}
            </div>
          </div>

          <h3 className="text-xl sm:text-2xl font-extrabold text-white mb-1.5 sm:mb-2">
            Chat-to-Call Command Center
          </h3>
          <p className="text-slate-300 text-xs sm:text-[0.925rem] leading-relaxed m-0">
            Our AI Advisor engages authors on Messenger, Instagram, and Web, answers book questions, and autonomously converts interested authors into live phone calls.
          </p>
        </div>

        {/* Action Badges on the right */}
        <div className="flex flex-col sm:flex-row md:flex-col items-stretch md:items-end gap-2 pt-2 md:pt-0 border-t border-slate-800/80 md:border-t-0 flex-shrink-0">
          <WidgetModeSwitch initialConfig={widgetConfig} variant="dark" />

          <div
            className="text-[0.78rem] sm:text-[0.85rem] font-semibold text-amber-300/90 bg-white/5 border border-amber-500/20 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl font-mono truncate text-center sm:text-left flex items-center justify-center sm:justify-start gap-1.5"
            title={agentId}
          >
            <span className="text-slate-400 font-sans text-xs">Agent:</span>
            <span className="truncate">{agentId}</span>
          </div>

          {displayPhoneNumber && (
            <a
              href={`tel:${displayPhoneNumber}`}
              className="text-[0.82rem] sm:text-[0.85rem] font-semibold text-emerald-300 bg-emerald-950/70 hover:bg-emerald-900/80 border border-emerald-400/40 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl font-mono flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-95 text-center shadow-xs"
              title="Click to dial test call from phone"
            >
              <PhoneCall size={14} className="text-emerald-400" />
              <span>{displayPhoneNumber}</span>
              <span className="text-[10px] uppercase font-sans font-bold bg-emerald-500/20 px-1.5 py-0.5 rounded text-emerald-200 ml-1">
                Dial
              </span>
            </a>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. Live Omnichannel Conversations Hub (PRIMARY FOCUS: CHAT)   */}
      {/* ------------------------------------------------------------- */}
      <DashboardChatFeed initialChats={recentChats} />

      {/* ------------------------------------------------------------- */}
      {/* 4. Recent Inbound & Voice Leads (VOICE CALLS INTEGRATED)       */}
      {/* ------------------------------------------------------------- */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden p-4 sm:p-6 md:p-7">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 mb-5 sm:mb-6">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-xs">
                <Users size={15} />
              </div>
              <h3 className="text-base sm:text-[1.15rem] font-bold text-slate-900">
                Recent Inbound & Voice Leads
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1 hidden sm:block">
              Qualified author leads ready for consultant calls or automated follow-up.
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <CleanDbClientButton action={clearDatabaseAction} />
            <Link
              href="/leads/create"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white rounded-xl font-bold text-xs sm:text-sm transition-all shadow-[0_4px_12px_rgba(245,158,11,0.3)] hover:-translate-y-px hover:shadow-[0_6px_16px_rgba(245,158,11,0.4)] active:scale-95"
            >
              <Plus size={16} />
              <span>Add New Lead</span>
            </Link>
          </div>
        </div>

        {/* 4a. Mobile Leads View (< 768px) */}
        <div className="block md:hidden space-y-3">
          {recentLeads.length === 0 ? (
            <div className="py-8 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-slate-200">
              No leads recorded.
            </div>
          ) : (
            recentLeads.map((lead: any) => (
              <div
                key={lead._id}
                className="bg-slate-50/70 border border-slate-200/90 rounded-xl p-3.5 space-y-2.5 hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/leads/${lead._id}`}
                    className="font-bold text-slate-900 text-sm hover:text-amber-600 transition-colors truncate"
                  >
                    {lead.firstName} {lead.lastName}
                  </Link>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize flex-shrink-0 ${lead.callStatus === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : lead.callStatus === 'failed'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : lead.callStatus === 'in_progress'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                  >
                    {lead.callStatus.replace('_', ' ')}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600">
                  <a
                    href={`tel:${lead.phoneNumber}`}
                    className="inline-flex items-center gap-1.5 font-medium hover:text-amber-600 transition-colors"
                  >
                    <PhoneCall size={13} className="text-slate-400" />
                    <span>{lead.phoneNumber || 'Pending'}</span>
                  </a>

                  <span className="px-2 py-0.5 bg-white border border-slate-200 text-slate-600 rounded-md text-[10px] font-semibold capitalize">
                    {lead.status === 'manual' ? 'Manual' : 'Automatic'}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                  <span className="text-[11px] text-slate-400">
                    {new Date(lead.createdAt).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>

                  <Link
                    href={`/leads/${lead._id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 active:scale-95 transition-all"
                  >
                    <span>View Details</span>
                    <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>

        {/* 4b. Desktop Leads Table (>= 768px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead className="bg-slate-50 text-slate-500 text-[0.75rem] font-bold uppercase tracking-[0.05em]">
              <tr>
                <th className="px-5 py-3.5 border-b border-slate-200 rounded-tl-lg">Lead Name</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Phone Number</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Call Type</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Call Status</th>
                <th className="px-5 py-3.5 border-b border-slate-200">Date Added</th>
                <th className="px-5 py-3.5 border-b border-slate-200 rounded-tr-lg">Action</th>
              </tr>
            </thead>
            <tbody className="text-[0.9rem] text-slate-700">
              {recentLeads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                    No leads available.
                  </td>
                </tr>
              ) : (
                recentLeads.map((lead: any, index: number) => (
                  <tr key={lead._id} className="hover:bg-slate-50 transition-colors">
                    <td className={`px-5 py-4 font-bold border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      {lead.firstName} {lead.lastName}
                    </td>
                    <td className={`px-5 py-4 border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      {lead.phoneNumber}
                    </td>
                    <td className={`px-5 py-4 border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-[0.75rem] font-bold capitalize">
                        {lead.status === 'manual' ? 'Manual' : 'Automatic'}
                      </span>
                    </td>
                    <td className={`px-5 py-4 border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      <span className={`px-3 py-1 rounded-full text-[0.75rem] font-bold capitalize ${lead.callStatus === 'completed' ? 'bg-emerald-50 text-emerald-600' :
                          lead.callStatus === 'failed' ? 'bg-red-50 text-red-600' :
                            lead.callStatus === 'in_progress' ? 'bg-indigo-50 text-indigo-600' :
                              'bg-slate-100 text-slate-600'
                        }`}>
                        {lead.callStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className={`px-5 py-4 border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      {new Date(lead.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className={`px-5 py-4 border-b border-slate-200 ${index === recentLeads.length - 1 ? 'border-none' : ''}`}>
                      <Link
                        href={`/leads/${lead._id}`}
                        className="inline-flex items-center justify-center px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-[0.8rem] font-semibold hover:bg-slate-50 hover:border-slate-300 transition-colors"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
