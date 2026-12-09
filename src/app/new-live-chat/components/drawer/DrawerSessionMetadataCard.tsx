'use client';

import React from 'react';
import { Bot, BotOff } from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';
import WidgetStatusControlBadge from '@/components/live-widget/WidgetStatusControlBadge';
import CountryFlag from '../CountryFlag';
import FollowUpEmailCard from '../FollowUpEmailCard';
import {
  formatStayDuration,
  formatVisitorDateTime,
  getVisitorStayDurationSeconds,
  getVisitorTelemetrySummary,
  getVisitorTrafficDetails,
} from '../types';

interface DrawerSessionMetadataCardProps {
  chatDoc: any;
  lead: any;
  runtimeConfig: NewLiveChatRuntimeConfig;
  togglingChatId: string | null;
  onToggleAgent: (chatId: string, currentEnabled: boolean) => void;
  onRemoteOpenWidget?: (sessionId: string) => void;
  openingWidgetSessionId?: string | null;
}

export default function DrawerSessionMetadataCard({
  chatDoc,
  lead,
  runtimeConfig,
  togglingChatId,
  onToggleAgent,
  onRemoteOpenWidget,
  openingWidgetSessionId,
}: DrawerSessionMetadataCardProps) {
  const dTime = formatVisitorDateTime(
    chatDoc.rawWebhookPayload?.visitor?.firstVisitedAt || chatDoc.createdAt || chatDoc.updatedAt
  );
  const dCountry = chatDoc.country || chatDoc.rawWebhookPayload?.visitor?.country;
  const dCode = chatDoc.countryCode || chatDoc.rawWebhookPayload?.visitor?.countryCode;
  const dIp = chatDoc.ip || chatDoc.rawWebhookPayload?.visitor?.ip;
  const dCity = chatDoc.city || chatDoc.rawWebhookPayload?.visitor?.city;
  const dRegion = chatDoc.region || chatDoc.rawWebhookPayload?.visitor?.region;
  const dRegionCode = chatDoc.regionCode || chatDoc.rawWebhookPayload?.visitor?.regionCode;
  const dFullAddress = chatDoc.fullAddress || chatDoc.rawWebhookPayload?.visitor?.fullAddress;
  const dUrl = chatDoc.pageUrl || chatDoc.rawWebhookPayload?.visitor?.pageUrl;
  const dTraffic = getVisitorTrafficDetails(chatDoc);
  const telemetry = getVisitorTelemetrySummary(chatDoc);
  const stayedStr = formatStayDuration(getVisitorStayDurationSeconds(chatDoc));
  const advisorLabel = resolveLiveChatAdvisorName(runtimeConfig?.advisorName);

  return (
    <>
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-col gap-1.5 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-slate-500">Session: {chatDoc.senderPsid}</span>
            <WidgetStatusControlBadge
              chat={chatDoc}
              onRemoteOpenWidget={onRemoteOpenWidget}
              openingWidgetSessionId={openingWidgetSessionId}
              compact
            />
          </div>
          <span className="text-slate-500 font-medium">
            {chatDoc.messages?.length || 0} turns • Visited{' '}
            <span className="font-bold text-slate-800">{dTime.dateStr}</span> (🇺🇸 {dTime.timeEst})
          </span>
        </div>

        {(dCountry || dIp || dUrl || dFullAddress) && (
          <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-200/60 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              {(dCountry || dCode) && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold border border-emerald-300">
                  <CountryFlag countryCode={dCode || dCountry} countryName={dCountry} />
                  <span>{dCountry || dCode}</span>
                </span>
              )}
              {dTraffic.isGoogleAds && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-bold border border-blue-200">
                  🎯 Google Ads{dTraffic.utmCampaign ? `: ${dTraffic.utmCampaign}` : ''}
                </span>
              )}
              {dRegion && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-semibold border border-blue-200">
                  <span>🏛️</span>
                  <span>
                    State: {dRegion}
                    {dRegionCode && dRegionCode !== dRegion ? ` (${dRegionCode})` : ''}
                  </span>
                </span>
              )}
              {dCity && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 text-purple-800 font-semibold border border-purple-200">
                  <span>🏙️</span>
                  <span>City: {dCity}</span>
                </span>
              )}
              {dIp && (
                <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-300 text-[10px]">
                  🌐 IP: {dIp}
                </span>
              )}
            </div>

            {(dFullAddress || dUrl) && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600 bg-slate-100/70 rounded-md px-2.5 py-1.5 border border-slate-200/80">
                {dFullAddress && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-slate-700">📍 Address:</span>
                    <span className="font-medium text-slate-900">{dFullAddress}</span>
                  </div>
                )}
                {dUrl && (
                  <div className="flex items-center gap-1 truncate max-w-full">
                    <span className="font-bold text-slate-500">🔗 Page:</span>
                    <a
                      href={dUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-amber-700 hover:underline truncate font-mono"
                      title={dUrl}
                    >
                      {dUrl}
                    </a>
                  </div>
                )}
              </div>
            )}

            <div className="mt-1 rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5 text-[10px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-extrabold uppercase tracking-wide text-slate-500">
                  Traceability:
                </span>
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                  {telemetry.label}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  Exit: {telemetry.exitLabel}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  Stayed: {stayedStr}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                  {telemetry.hasInteracted ? 'Scrolled / Clicked' : 'Zero Page Interaction'}
                </span>
              </div>

              {telemetry.ipHistory.length > 1 && (
                <div className="flex flex-wrap items-center gap-1 text-slate-500">
                  <span className="font-bold">IP Changes:</span>
                  {telemetry.ipHistory.map((h, hIdx) => (
                    <span
                      key={hIdx}
                      className="font-mono px-1.5 py-0.2 rounded bg-slate-50 border border-slate-200"
                    >
                      {h.ip}
                      {h.city ? ` (${h.city})` : ''}
                    </span>
                  ))}
                </div>
              )}

              {telemetry.timeline.length > 0 && (
                <div className="max-h-24 overflow-y-auto space-y-0.5 pt-1 border-t border-slate-100 font-mono text-[10px] text-slate-600">
                  {telemetry.timeline.slice(-12).map((ev, eIdx) => (
                    <div key={eIdx} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        <span className="font-bold text-slate-800">{ev.event}</span>
                        {ev.exitReason ? ` (${ev.exitReason})` : ''}
                        {ev.staySeconds ? ` • ${ev.staySeconds}s` : ''}
                      </span>
                      <span className="text-slate-400 shrink-0">
                        {`${new Date(ev.timestamp).toLocaleTimeString('en-US', {
                          timeZone: 'America/New_York',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: true,
                        })} EST`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Auto-Reply + Remote Widget Open Toolbar */}
      <div
        className={`px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 transition-colors ${
          chatDoc.agentEnabled !== false
            ? 'bg-emerald-50/90 border-emerald-200/90'
            : 'bg-rose-50/90 border-rose-200/90'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                chatDoc.agentEnabled !== false ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'
              }`}
            />
            <p
              className={`text-xs font-extrabold ${
                chatDoc.agentEnabled !== false ? 'text-emerald-900' : 'text-rose-900'
              }`}
            >
              {chatDoc.agentEnabled !== false
                ? `${advisorLabel} Auto-Reply Active`
                : 'Human Takeover Active'}
            </p>
          </div>
          <p
            className={`text-[11px] mt-0.5 ${
              chatDoc.agentEnabled !== false ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {chatDoc.agentEnabled !== false
              ? 'AI advisor is answering this website visitor automatically. Click to take over.'
              : 'AI advisor is paused. You can send live replies below as a human consultant.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => onToggleAgent(chatDoc._id, chatDoc.agentEnabled !== false)}
            disabled={togglingChatId === chatDoc._id}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border shadow-xs transition-all disabled:opacity-50 whitespace-nowrap cursor-pointer ${
              chatDoc.agentEnabled !== false
                ? 'bg-white text-rose-800 border-rose-300 hover:bg-rose-100'
                : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-100'
            }`}
          >
            {chatDoc.agentEnabled !== false ? (
              <>
                <BotOff className="w-3.5 h-3.5" />
                <span>Stop {advisorLabel} / Take Over</span>
              </>
            ) : (
              <>
                <Bot className="w-3.5 h-3.5" />
                <span>Resume {advisorLabel} Auto-Reply</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Consultant Follow-Up Email Approval Card (HITL) */}
      <div className="p-3 bg-slate-50/70 border-b border-slate-200/80">
        <FollowUpEmailCard chat={chatDoc} lead={lead} />
      </div>
    </>
  );
}

