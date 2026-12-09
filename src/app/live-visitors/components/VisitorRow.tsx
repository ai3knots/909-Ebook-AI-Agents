'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { MessageSquare, MonitorUp } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import CountryFlag from '@/app/new-live-chat/components/CountryFlag';
import { getVisitorCountryName } from '@/app/new-live-chat/components/types';
import {
  STATUS_LABEL,
  isNewVisitor,
  visitorDevice,
  visitorLeadLine,
  visitorName,
  visitorPage,
  visitorPages,
  visitorSource,
  visitorStatus,
  visitorTimeOnSite,
  type VisitorStatus,
} from '../visitorFormat';

const STATUS_TONE: Record<VisitorStatus, 'success' | 'indigo' | 'amber' | 'neutral'> = {
  lead: 'success',
  chatting: 'indigo',
  widget_open: 'amber',
  browsing: 'neutral',
};

/** Asks the visitor's browser to open the chat window (same signal the chat hub sends). */
async function openWidgetOnScreen(sessionId: string) {
  const res = await fetch('/api/new-live-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'admin_open_widget', sessionId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || 'Could not open the chat on their screen');
}

export default function VisitorRow({
  visitor,
  nowMs,
  chatHref,
}: {
  visitor: any;
  nowMs: number;
  chatHref: (chatId: string) => string;
}) {
  const [opening, setOpening] = useState(false);
  const status = visitorStatus(visitor, nowMs);
  const page = visitorPage(visitor);
  const fresh = isNewVisitor(visitor, nowMs);
  const location = [visitor.city, getVisitorCountryName(visitor)].filter(Boolean).join(', ');

  const onOpenWidget = async () => {
    setOpening(true);
    try {
      await openWidgetOnScreen(visitor.senderPsid);
      toast.success('Chat window opened on their screen');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open the chat');
    } finally {
      setOpening(false);
    }
  };

  return (
    <tr className={fresh ? 'bg-emerald-50/50' : 'hover:bg-slate-50/80'}>
      <td className="py-3 px-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          {visitorName(visitor)}
          {fresh && <Badge tone="success" pulse>NEW</Badge>}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
          <CountryFlag countryCode={visitor.countryCode} />
          {location || 'Unknown location'} · {visitorDevice(visitor)}
        </div>
      </td>
      <td className="py-3 px-4 max-w-[280px]">
        <a href={page.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium text-slate-800 hover:underline" title={page.url}>
          {page.label}
        </a>
        <p className="mt-0.5 text-[11px] text-slate-400">{visitorPages(visitor)} pages · {visitorSource(visitor)}</p>
      </td>
      <td className="py-3 px-4 text-sm font-semibold text-slate-700 whitespace-nowrap">{visitorTimeOnSite(visitor, nowMs)}</td>
      <td className="py-3 px-4">
        <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
        {status === 'lead' && <p className="mt-1 text-[11px] text-slate-500">{visitorLeadLine(visitor)}</p>}
      </td>
      <td className="py-3 px-4 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-1.5">
          {status !== 'browsing' && status !== 'widget_open' && (
            <Link href={chatHref(visitor._id)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
              <MessageSquare className="w-3 h-3" /> Open chat
            </Link>
          )}
          <Button size="xs" variant="secondary" loading={opening} onClick={onOpenWidget} leftIcon={<MonitorUp className="w-3 h-3" />}>
            Open chat on screen
          </Button>
        </div>
      </td>
    </tr>
  );
}
