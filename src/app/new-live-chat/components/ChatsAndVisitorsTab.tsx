'use client';

import React from 'react';
import Link from 'next/link';
import { PhoneCall, Trash2, MessageSquare, Maximize2, Loader2 } from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import CountryFlag from './CountryFlag';
import {
  UnifiedDrawerTarget,
  getLeadIdStr,
  isRealPhone,
  hasVisitorChatted,
  getVisitorTrafficDetails,
  getLiveWidgetState,
  getVisitorDomain,
  getVisitorVisitCount,
  getVisitorStayDurationSeconds,
  getVisitorTelemetrySummary,
  formatStayDuration,
  isVisitorCurrentlyOnline,
  formatVisitorDateTime,
  resolveVisitorDisplayName,
} from './types';

interface ChatsAndVisitorsTabProps {
  filteredChats: any[];
  selectedChatIds: Set<string>;
  onToggleSelectAll: () => void;
  onToggleSelectOne: (chatId: string) => void;
  leadById: Map<string, any>;
  callsByLeadId: Map<string, any[]>;
  runtimeConfig: NewLiveChatRuntimeConfig;
  now?: number;
  onOpenDrawer: (opts: UnifiedDrawerTarget) => void;
  onDeleteSingleChat: (chatId: string) => void;
  onRemoteOpenWidget?: (sessionId: string) => void;
  openingWidgetSessionId?: string | null;
}

export default function ChatsAndVisitorsTab({
  filteredChats,
  selectedChatIds,
  onToggleSelectAll,
  onToggleSelectOne,
  leadById,
  callsByLeadId,
  runtimeConfig,
  now = Date.now(),
  onOpenDrawer,
  onDeleteSingleChat,
  onRemoteOpenWidget,
  openingWidgetSessionId = null,
}: ChatsAndVisitorsTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
              <th className="py-3.5 px-4 w-10">
                <input
                  type="checkbox"
                  checked={
                    filteredChats.length > 0 &&
                    filteredChats.every((c) => selectedChatIds.has(c._id))
                  }
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  title="Select All Filtered Chats & Visitors"
                />
              </th>
              <th className="py-3.5 px-4">Author / Visitor</th>
              <th className="py-3.5 px-4">Summary, Landing Page & Traffic</th>
              <th className="py-3.5 px-4">Engagement & Link</th>
              <th className="py-3.5 px-4">Outcome</th>
              <th className="py-3.5 px-4">Visit Date & Time</th>
              <th className="py-3.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredChats.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                  No website visitors or live chat sessions match your current filter.
                </td>
              </tr>
            ) : (
              filteredChats.map((chat) => {
                const lid = getLeadIdStr(chat.leadId);
                const leadObj =
                  (typeof chat.leadId === 'object' ? chat.leadId : null) ||
                  (lid ? leadById.get(lid) : null);
                const authorName = resolveVisitorDisplayName(chat, leadObj);
                const phone = isRealPhone(leadObj?.phoneNumber) ? leadObj.phoneNumber : '';
                const relatedCallsCount = lid ? callsByLeadId.get(lid)?.length || 0 : 0;
                const isSelected = selectedChatIds.has(chat._id);
                const hasChatted = hasVisitorChatted(chat);
                const msgCount = chat.messages?.length || 0;
                const traffic = getVisitorTrafficDetails(chat);
                const visitCount = getVisitorVisitCount(chat);
                const staySecs = getVisitorStayDurationSeconds(chat, now);
                const stayLabel = formatStayDuration(staySecs);
                const isOnlineNow = isVisitorCurrentlyOnline(chat, now);
                const telemetry = getVisitorTelemetrySummary(chat, now);
                const visitTime = formatVisitorDateTime(
                  chat.rawWebhookPayload?.visitor?.firstVisitedAt ||
                  chat.createdAt ||
                  chat.updatedAt,
                  now
                );
                const lastMsg =
                  chat.messages && chat.messages.length > 0
                    ? chat.messages[chat.messages.length - 1]?.content ||
                    chat.messages[chat.messages.length - 1]?.text
                    : '';

                return (
                  <tr
                    key={chat._id}
                    onClick={() =>
                      onOpenDrawer({
                        chatId: chat._id,
                        leadId: lid || undefined,
                        initialView: 'chat',
                      })
                    }
                    className={`transition-colors cursor-pointer ${isSelected ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                      }`}
                  >
                    <td
                      className="py-3.5 px-4"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelectOne(chat._id)}
                        className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                    </td>

                    <td className="py-3.5 px-4 min-w-[230px]">
                      <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span>{authorName}</span>
                        {isOnlineNow ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-500 text-white shadow-xs animate-pulse">
                            <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            <span>LIVE NOW</span>
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 text-slate-500 border border-slate-200"
                            title={`Visitor offline (${telemetry.exitLabel})`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            <span>{telemetry.exitLabel}</span>
                          </span>
                        )}
                      </div>

                      {/* Visitor Country Flag Image & IP Tag */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const vCountry =
                            chat.country || chat.rawWebhookPayload?.visitor?.country;
                          const vCode =
                            chat.countryCode || chat.rawWebhookPayload?.visitor?.countryCode;
                          const vIp = chat.ip || chat.rawWebhookPayload?.visitor?.ip;
                          const vCity = chat.city || chat.rawWebhookPayload?.visitor?.city;
                          const vRegion = chat.region || chat.rawWebhookPayload?.visitor?.region;
                          const vRegionCode =
                            chat.regionCode || chat.rawWebhookPayload?.visitor?.regionCode;
                          const vAddress =
                            chat.fullAddress || chat.rawWebhookPayload?.visitor?.fullAddress;
                          const isLocal = vCountry === 'Localhost' || vIp === '127.0.0.1';

                          if (isLocal) {
                            return (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300"
                                title="Local development visitor"
                              >
                                <span>💻</span>
                                <span>Localhost</span>
                                <span className="font-mono text-slate-500 font-normal">
                                  ({vIp || '127.0.0.1'})
                                </span>
                              </span>
                            );
                          }

                          if (vCountry || vAddress || vCode) {
                            const locationSummary = [
                              vCity,
                              vRegionCode || vRegion,
                              vCountry && !vCity ? vCountry : vCode || vCountry,
                            ]
                              .filter(Boolean)
                              .join(', ');

                            return (
                              <span
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-900 border border-emerald-300 shadow-xs"
                                title={`Country: ${vCountry || vCode || 'Unknown'}\nComplete Address: ${vAddress || vCountry || 'Unknown'}\nIP: ${vIp || 'Unknown'}`}
                              >
                                <CountryFlag
                                  countryCode={vCode || vCountry}
                                  countryName={vCountry}
                                />
                                <span>{locationSummary || vCountry}</span>
                                {vIp && (
                                  <span className="text-emerald-700/75 font-mono text-[10px] font-normal">
                                    ({vIp})
                                  </span>
                                )}
                              </span>
                            );
                          }

                          if (vIp) {
                            return (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 text-slate-700 border border-slate-200">
                                🌐 IP: {vIp}
                              </span>
                            );
                          }

                          return (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-slate-400 bg-slate-50 border border-slate-200">
                              🌐 Location Pending
                            </span>
                          );
                        })()}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {hasChatted ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                            💬 Chatted ({msgCount})
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            👁️ Page Visit Only
                          </span>
                        )}

                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          {traffic.deviceType === 'Mobile' ? '📱 Mobile' : '💻 Desktop'}
                        </span>

                        {chat.agentEnabled === false ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                            Human Takeover
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {runtimeConfig?.advisorName
                              ? `${runtimeConfig.advisorName} Active`
                              : 'AI Active'}
                          </span>
                        )}
                        {phone && (
                          <span className="font-mono text-[11px] text-slate-600 font-semibold">
                            {phone}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 max-w-md">
                      <p className="text-slate-700 line-clamp-2 leading-relaxed">
                        {chat.chatSummary ||
                          lastMsg ||
                          (traffic.widgetOpened
                            ? 'Opened live chat widget on website (0 messages sent)'
                            : 'Landed on website page (Visited Only — did not open chat)')}
                      </p>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex flex-wrap items-center gap-2">
                        <span>
                          ID: {chat.senderPsid} • {msgCount} msgs
                        </span>
                        {traffic.isGoogleAds && (
                          <span className="px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 font-sans font-bold">
                            🎯 Google Ads
                            {traffic.utmCampaign ? `: ${traffic.utmCampaign}` : ''}
                          </span>
                        )}
                      </div>
                      {(() => {
                        const pUrl = chat.pageUrl || chat.rawWebhookPayload?.visitor?.pageUrl;
                        const domain = getVisitorDomain(chat);
                        if (pUrl) {
                          return (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-mono font-bold shrink-0">
                                🌐 {domain}
                              </span>
                              <div
                                className="text-[10px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 max-w-xs truncate font-mono"
                                title={pUrl}
                              >
                                🔗 {pUrl}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            🌐 {domain}
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        {lid ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            Lead Linked
                          </span>
                        ) : hasChatted ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            Chatted (No Lead Yet)
                          </span>
                        ) : msgCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                            Visitor Only • {msgCount} Auto Msg{msgCount > 1 ? 's' : ''}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                            Visitor Only • 0 Msgs
                          </span>
                        )}

                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${isOnlineNow
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-indigo-50/70 text-indigo-900 border-indigo-200'
                              }`}
                            title="Active visible time spent on the website"
                          >
                            ⏱️ Stayed: {stayLabel}
                          </span>

                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${visitCount > 1
                                ? 'bg-purple-50 text-purple-800 border-purple-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            title="Number of visits by this user on the same calendar day"
                          >
                            {visitCount > 1
                              ? `🔄 ${visitCount} Visits Today`
                              : '1st Visit Today'}
                          </span>

                          {!hasChatted && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${telemetry.tone === 'rose'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : telemetry.tone === 'amber'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : telemetry.tone === 'indigo'
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              title={`Traceability: ${telemetry.label} • Exit: ${telemetry.exitLabel} • Interacted: ${telemetry.hasInteracted ? 'Yes' : 'No'}`}
                            >
                              {telemetry.label}
                            </span>
                          )}
                        </div>

                        {relatedCallsCount > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold flex items-center gap-1">
                            <PhoneCall className="w-2.5 h-2.5" />
                            {relatedCallsCount} Call{relatedCallsCount > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {(() => {
                        const widgetLive = getLiveWidgetState(chat, now);
                        return (
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${(chat.chatOutcome || '').toLowerCase().includes('lead') || lid
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : hasChatted
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                }`}
                            >
                              {lid
                                ? chat.chatOutcome || 'Lead Captured'
                                : hasChatted
                                  ? chat.chatOutcome && chat.chatOutcome !== 'Visited Page'
                                    ? chat.chatOutcome
                                    : 'Discovery Chat'
                                  : traffic.widgetOpened
                                    ? 'Opened Widget'
                                    : 'Visited Page'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${widgetLive.badgeClass}`}
                            >
                              {widgetLive.label}
                            </span>
                          </div>
                        );
                      })()}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="space-y-0.5">
                        <div className="font-bold text-slate-900 text-[11px] flex items-center gap-1.5">
                          <span>{visitTime.dateStr}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                            {visitTime.relative}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-emerald-700">
                          🇺🇸 {visitTime.timeEst}
                        </div>
                      </div>
                    </td>

                    <td
                      className="py-3.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {onRemoteOpenWidget && isOnlineNow && (() => {
                          const wLive = getLiveWidgetState(chat, now);
                          const isOpening = openingWidgetSessionId === chat.senderPsid;
                          return (
                            <button
                              type="button"
                              onClick={() => onRemoteOpenWidget(chat.senderPsid)}
                              disabled={isOpening || wLive.state === 'open'}
                              title={
                                wLive.state === 'open'
                                  ? 'Widget is already open on visitor screen'
                                  : 'Remotely open chat widget on visitor screen'
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-60 ${wLive.state === 'open'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-violet-50 hover:bg-violet-100 text-violet-700 border-violet-200'
                                }`}
                            >
                              {isOpening ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Maximize2 className="w-3 h-3" />
                              )}
                              <span>{wLive.state === 'open' ? 'Open ✓' : 'Open Widget'}</span>
                            </button>
                          );
                        })()}
                        <Link
                          href={`/chats/${chat._id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] border border-indigo-200 transition-colors cursor-pointer"
                          title="Open Dedicated Full-Screen Chat Room"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>Chat Room ↗</span>
                        </Link>
                        <button
                          onClick={() =>
                            onOpenDrawer({
                              chatId: chat._id,
                              leadId: lid || undefined,
                              initialView: 'chat',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] transition-colors cursor-pointer"
                        >
                          View Chat & Call
                        </button>
                        <button
                          onClick={() => onDeleteSingleChat(chat._id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete Chat Session"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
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
  );
}

