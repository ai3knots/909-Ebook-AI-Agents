'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button } from '@/components/ui';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import { formatDateTimeEst } from '@/lib/shared';
import { claimSalesLeadAction, closeSalesLeadAction } from '@/actions/salesQueue.actions';
import type { SalesQueueItem } from '@/services/handoff/salesQueue.service';

/** What to try first, per reason: a blocked number will not ring from our caller ID. */
const NEXT_STEP: Record<string, string> = {
  sip_603: 'Our number is blocked: text or email first, or call from a different number.',
  unreachable_5_calls: 'Try a personal call at a different time of day, then text or email.',
};

function ReasonCell({ item }: { item: SalesQueueItem }) {
  return (
    <div className="space-y-1 max-w-md">
      <Badge tone={item.reason === 'sip_603' ? 'danger' : 'warning'}>{item.reasonLabel}</Badge>
      <p className="text-xs text-slate-500">
        {item.unconnectedStreak} unconnected in a row{item.sip603Streak ? ` · ${item.sip603Streak} × SIP 603` : ''}
      </p>
      {item.lastFailure && <p className="text-xs text-slate-600 line-clamp-2" title={item.lastFailure}>Last: {item.lastFailure}</p>}
      {item.state !== 'closed' && NEXT_STEP[item.reason] && (
        <p className="text-xs font-semibold text-amber-700">{NEXT_STEP[item.reason]}</p>
      )}
    </div>
  );
}

function RowActions({ item }: { item: SalesQueueItem }) {
  const router = useRouter();
  const done = () => router.refresh();
  const claim = useAsyncAction(claimSalesLeadAction, { successMessage: 'Lead claimed: it is yours now.' });
  const close = useAsyncAction(closeSalesLeadAction, { successMessage: 'Lead closed.' });

  if (item.state === 'closed') {
    return <Badge tone="neutral">{item.closedAs === 'dead' ? 'Marked Dead' : 'Handled'}</Badge>;
  }
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {item.state === 'bot_done' && (
        <Button size="xs" variant="primary" loading={claim.isLoading} onClick={() => claim.execute([item.leadId]).then(done)}>
          Claim
        </Button>
      )}
      <Button size="xs" variant="success" loading={close.isLoading} onClick={() => close.execute([item.leadId, 'handled']).then(done)}>
        Done
      </Button>
      <Button size="xs" variant="subtle-danger" loading={close.isLoading} onClick={() => close.execute([item.leadId, 'dead']).then(done)}>
        Mark Dead
      </Button>
    </div>
  );
}

export default function SalesQueueRow({ item }: { item: SalesQueueItem }) {
  return (
    <tr className="align-top hover:bg-slate-50/60">
      <td className="py-3 px-4">
        <Link href={`/leads/${item.leadId}`} className="font-bold text-slate-900 hover:underline">
          {item.name}
        </Link>
        <p className="text-sm font-mono text-slate-700">{item.phoneNumber || 'No phone'}</p>
        {item.email && <p className="text-xs text-slate-500">{item.email}</p>}
        {item.leadSource && <p className="text-[11px] text-slate-400">{item.leadSource}</p>}
      </td>
      <td className="py-3 px-4">
        <ReasonCell item={item} />
      </td>
      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
        {formatDateTimeEst(item.handedOverAt)}
        {item.claimedBy && <p className="mt-1 text-indigo-700 font-semibold">Claimed by {item.claimedBy}</p>}
      </td>
      <td className="py-3 px-4 text-right">
        <RowActions item={item} />
      </td>
    </tr>
  );
}
