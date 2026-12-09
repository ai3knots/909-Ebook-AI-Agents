'use client';

import React from 'react';
import Link from 'next/link';
import { Radio } from 'lucide-react';
import { Card, EmptyState, StatCard } from '@/components/ui';
import VisitorRow from './components/VisitorRow';
import { useLiveVisitorsFeed } from './hooks/useLiveVisitorsFeed';
import { isNewVisitor, visitorStatus } from './visitorFormat';

const NEW_IN_HEADER_MS = 10 * 60 * 1000;

export default function LiveVisitorsClient({
  initialVisitors,
  serverNowMs,
  companyName,
  chatHrefBase,
  showStatsLink,
}: {
  initialVisitors: any[];
  serverNowMs: number;
  companyName: string;
  /** Where "Open chat" goes; the chat id is appended. */
  chatHrefBase: string;
  showStatsLink: boolean;
}) {
  const { visitors, nowMs, connected } = useLiveVisitorsFeed(initialVisitors, serverNowMs);
  const chatting = visitors.filter((v) => ['chatting', 'lead'].includes(visitorStatus(v, nowMs))).length;
  const arrivedRecently = visitors.filter((v) => {
    const started = v?.rawWebhookPayload?.visitor?.firstVisitedAt || v?.createdAt;
    return started && nowMs - new Date(started).getTime() <= NEW_IN_HEADER_MS;
  }).length;
  const newFirst = [...visitors].sort((a, b) => Number(isNewVisitor(b, nowMs)) - Number(isNewVisitor(a, nowMs)));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            Live Visitors
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${connected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              {connected ? '● Live' : 'Reconnecting…'}
            </span>
          </h1>
          <p className="text-sm text-slate-500">
            Who is on {companyName}&apos;s website right now. Visitors leave this list when they leave the site.
          </p>
        </div>
        {showStatsLink && (
          <Link href="/live-stats" className="text-sm font-bold text-amber-700 hover:underline">
            Visitor history & stats →
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StatCard label="On the site now" value={visitors.length} tone="emerald" icon={<Radio className="w-5 h-5" />} />
        <StatCard label="Chatting now" value={chatting} tone="indigo" />
        <StatCard label="Arrived in the last 10 min" value={arrivedRecently} tone="amber" />
      </div>

      <Card padding="none">
        {newFirst.length === 0 ? (
          <EmptyState icon={<Radio className="w-6 h-6" />} title="Nobody is on the site right now" description="Visitors appear here the moment they open a page with the chat widget." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="py-2.5 px-4 font-bold">Visitor</th>
                  <th className="py-2.5 px-4 font-bold">Current page & source</th>
                  <th className="py-2.5 px-4 font-bold">On site</th>
                  <th className="py-2.5 px-4 font-bold">Status</th>
                  <th className="py-2.5 px-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {newFirst.map((visitor) => (
                  <VisitorRow key={visitor._id} visitor={visitor} nowMs={nowMs} chatHref={(id) => `${chatHrefBase}${id}`} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
