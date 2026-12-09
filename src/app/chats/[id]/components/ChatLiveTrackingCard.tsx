'use client';

import React from 'react';
import { Globe, Link2, Radio } from 'lucide-react';
import WidgetStatusControlBadge from '@/components/live-widget/WidgetStatusControlBadge';

interface ChatLiveTrackingCardProps {
  trackingMetadata?: {
    appId?: string;
    pageUrl?: string;
    referrer?: string;
    ip?: string;
    callbackUrl?: string;
    [key: string]: any;
  } | null;
  visitorInfo?: any;
  chat?: any;
  now?: number;
}

export default function ChatLiveTrackingCard({
  trackingMetadata,
  visitorInfo,
  chat,
  now,
}: ChatLiveTrackingCardProps) {
  const isWebChat = !chat?.platform || chat.platform === 'web';
  const activePageUrl = trackingMetadata?.pageUrl || visitorInfo?.pageUrl || null;
  const activeReferrer = trackingMetadata?.referrer || visitorInfo?.referrer || null;
  const activeIp = trackingMetadata?.ip || visitorInfo?.ip || null;
  const activeLocation = [visitorInfo?.city, visitorInfo?.region, visitorInfo?.country]
    .filter(Boolean)
    .join(', ');

  if (!trackingMetadata && !visitorInfo && !(isWebChat && chat)) return null;

  const hasContent = Boolean(
    isWebChat && chat ||
    trackingMetadata?.appId ||
    activePageUrl ||
    activeReferrer ||
    activeIp ||
    activeLocation ||
    trackingMetadata?.callbackUrl
  );

  if (!hasContent) return null;

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 border border-indigo-400/20">
            <Globe className="w-4 h-4 text-indigo-500" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Live Application & Widget Tracking</h3>
            <p className="text-[11px] text-slate-400 font-medium">Real-time visitor telemetry & remote widget control</p>
          </div>
        </div>
      </div>

      {isWebChat && chat && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-slate-600">Chat Widget Control:</span>
          <WidgetStatusControlBadge chat={chat} now={now} />
        </div>
      )}

      <div className="space-y-2.5 text-xs">
        {trackingMetadata?.appId && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <span className="text-slate-500 font-semibold">Application / Client ID:</span>
            <span className="font-mono font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
              {trackingMetadata.appId}
            </span>
          </div>
        )}

        {activePageUrl && (
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/60 space-y-1">
            <span className="text-slate-500 font-semibold block text-[11px]">Active Page URL:</span>
            <a
              href={activePageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-indigo-600 hover:text-indigo-800 hover:underline break-all text-[11px] flex items-center gap-1"
            >
              <Link2 className="w-3 h-3 shrink-0" />
              <span>{activePageUrl}</span>
            </a>
          </div>
        )}

        {activeLocation && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <span className="text-slate-500 font-semibold">Location:</span>
            <span className="font-semibold text-slate-800">{activeLocation}</span>
          </div>
        )}

        {activeReferrer && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <span className="text-slate-500 font-semibold">Traffic Referrer:</span>
            <span className="font-medium text-slate-700 truncate max-w-[200px]" title={activeReferrer}>
              {activeReferrer}
            </span>
          </div>
        )}

        {activeIp && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/60">
            <span className="text-slate-500 font-semibold">Visitor IP:</span>
            <span className="font-mono text-slate-700">{activeIp}</span>
          </div>
        )}

        {trackingMetadata?.callbackUrl && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-emerald-900">
            <span className="font-bold flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
              Live Outbound Webhook:
            </span>
            <span className="text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
              Connected
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
