'use client';

import React, { useState } from 'react';
import { Ban, PhoneOff, UserCheck, Users } from 'lucide-react';
import { Card, EmptyState, StatCard } from '@/components/ui';
import type { SalesQueueItem } from '@/services/handoff/salesQueue.service';
import { HANDOFF_SIP603_STREAK, HANDOFF_UNCONNECTED_STREAK } from '@/lib/handoff/handoffRules';
import SalesQueueRow from './components/SalesQueueRow';

type Tab = 'waiting' | 'claimed' | 'closed';

const TAB_STATE: Record<Tab, SalesQueueItem['state']> = { waiting: 'bot_done', claimed: 'claimed', closed: 'closed' };

export default function SalesQueueClient({ items }: { items: SalesQueueItem[] }) {
  const [tab, setTab] = useState<Tab>('waiting');
  const count = (state: SalesQueueItem['state']) => items.filter((i) => i.state === state).length;
  const blocked = items.filter((i) => i.state !== 'closed' && i.reason === 'sip_603').length;
  const rows = items.filter((i) => i.state === TAB_STATE[tab]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Sales Queue</h1>
        <p className="text-sm text-slate-500">
          Leads the AI caller could not reach. The bot stops calling after {HANDOFF_SIP603_STREAK} calls in a row
          blocked with SIP 603, or {HANDOFF_UNCONNECTED_STREAK} calls in a row that never connected (voicemail, no
          answer, silence). Blocked leads are listed first.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Waiting for a person" value={count('bot_done')} tone="amber" icon={<Users className="w-5 h-5" />} active={tab === 'waiting'} onClick={() => setTab('waiting')} />
        <StatCard label="Blocked (SIP 603)" value={blocked} tone="rose" icon={<Ban className="w-5 h-5" />} />
        <StatCard label="Claimed" value={count('claimed')} tone="indigo" icon={<UserCheck className="w-5 h-5" />} active={tab === 'claimed'} onClick={() => setTab('claimed')} />
        <StatCard label="Closed (14 days)" value={count('closed')} tone="slate" icon={<PhoneOff className="w-5 h-5" />} active={tab === 'closed'} onClick={() => setTab('closed')} />
      </div>

      <Card padding="none">
        {rows.length === 0 ? (
          <EmptyState icon={<Users className="w-6 h-6" />} title="Nothing here" description="Leads appear here as soon as the bot hands them over." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                  <th className="py-2.5 px-4 font-bold">Lead</th>
                  <th className="py-2.5 px-4 font-bold">Why the bot stopped</th>
                  <th className="py-2.5 px-4 font-bold">Handed over</th>
                  <th className="py-2.5 px-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((item) => (
                  <SalesQueueRow key={item.leadId} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
