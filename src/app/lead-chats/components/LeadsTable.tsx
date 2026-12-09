import React from 'react';
import Link from 'next/link';
import { UserCheck } from 'lucide-react';
import { EmptyState } from '@/components/ui';
import type { InboxLeadSummary } from '@/services/leadChat/leadChatInbox.service';
import { formatEst, leadFullName, leadPhone } from '../inboxFormat';

export default function LeadsTable({ leads }: { leads: InboxLeadSummary[] }) {
  if (leads.length === 0) {
    return (
      <EmptyState
        icon={<UserCheck className="w-6 h-6" />}
        title="No leads captured yet"
        description="When a visitor shares their contact details in the chat, they appear here for a call back."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
            <th className="py-2.5 px-4 font-bold">Name</th>
            <th className="py-2.5 px-4 font-bold">Phone</th>
            <th className="py-2.5 px-4 font-bold">Email</th>
            <th className="py-2.5 px-4 font-bold">Book</th>
            <th className="py-2.5 px-4 font-bold">Captured (EST)</th>
            <th className="py-2.5 px-4" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-sm">
          {leads.map((lead) => {
            const phone = leadPhone(lead);
            return (
              <tr key={lead._id} className="hover:bg-slate-50/80">
                <td className="py-3 px-4 font-semibold text-slate-900">{leadFullName(lead) || '—'}</td>
                <td className="py-3 px-4">
                  {phone ? (
                    <a href={`tel:${phone}`} className="font-semibold text-amber-700 hover:underline">
                      {phone}
                    </a>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="py-3 px-4 text-slate-600">{lead.email || '—'}</td>
                <td className="py-3 px-4 text-slate-600 max-w-[240px] truncate">{lead.bookTopic || '—'}</td>
                <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{formatEst(lead.createdAt)}</td>
                <td className="py-3 px-4 text-right">
                  <Link href={`/leads/${lead._id}`} className="text-xs font-bold text-amber-700 hover:underline">
                    Open lead →
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
