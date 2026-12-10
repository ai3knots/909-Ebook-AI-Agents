import React from 'react';
import { Layers, MessageSquare, PhoneIncoming } from 'lucide-react';
import { CHANNEL_META, detectLeadChannel, type ChannelDetectableLead } from '@/lib/shared/channel';
import { getPpcOriginMeta } from '@/lib/ppcOrigin';

export type BadgeTone =
  | 'neutral'
  | 'success'
  | 'danger'
  | 'warning'
  | 'info'
  | 'indigo'
  | 'amber';

export interface BadgeProps {
  tone?: BadgeTone;
  pulse?: boolean;
  icon?: React.ReactNode;
  title?: string;
  className?: string;
  children: React.ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-600 border-slate-200/80',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  danger: 'bg-rose-50 text-rose-700 border-rose-200/70',
  warning: 'bg-amber-50 text-amber-800 border-amber-200/80',
  info: 'bg-sky-50 text-sky-700 border-sky-200/70',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  amber: 'bg-amber-100 text-amber-900 border-amber-300/80',
};

/** Generic pill badge used across CRM tables, cards, and headers. */
export function Badge({
  tone = 'neutral',
  pulse = false,
  icon,
  title,
  className = '',
  children,
}: BadgeProps) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[0.72rem] font-extrabold border ${TONE_CLASSES[tone]} ${pulse ? 'animate-pulse' : ''} ${className}`}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}

/** Standardized call / lead / job status pill. */
export function StatusBadge({
  status,
  className = '',
}: {
  status?: string | null;
  className?: string;
}) {
  const raw = String(status || 'pending').toLowerCase();
  const label = raw.replace(/_/g, ' ');

  if (['completed', 'done', 'sent', 'open', 'healthy', 'online'].includes(raw)) {
    return (
      <Badge tone="success" className={`capitalize ${className}`}>
        {label}
      </Badge>
    );
  }
  if (['failed', 'error', 'dead', 'cancelled', 'canceled', 'overdue'].includes(raw)) {
    return (
      <Badge tone="danger" className={`capitalize ${className}`}>
        {label}
      </Badge>
    );
  }
  if (['scheduled', 'closed', 'callback_requested'].includes(raw)) {
    return (
      <Badge tone="indigo" className={`capitalize ${className}`}>
        {label}
      </Badge>
    );
  }
  if (['initiating', 'in_progress', 'ringing', 'dialing'].includes(raw)) {
    return (
      <Badge tone="warning" pulse className={`capitalize ${className}`}>
        {label}
      </Badge>
    );
  }
  if (['voicemail', 'no_answer', 'busy', 'pending_approval'].includes(raw)) {
    return (
      <Badge tone="warning" className={`capitalize ${className}`}>
        {label}
      </Badge>
    );
  }

  return (
    <Badge tone="neutral" className={`capitalize ${className}`}>
      {label}
    </Badge>
  );
}

/** Standardized lead/chat source channel badge. */
export function ChannelBadge({
  lead,
  className = '',
}: {
  lead: ChannelDetectableLead;
  className?: string;
}) {
  const key = detectLeadChannel(lead);
  const meta = CHANNEL_META[key];

  if (key === 'batch' && lead.batchName) {
    return (
      <span
        title={lead.batchName}
        className={`inline-flex items-center gap-1 text-[0.72rem] font-bold border px-2 py-0.5 rounded-md max-w-[140px] truncate ${meta.badgeClass} ${className}`}
      >
        <Layers size={11} className="shrink-0" />
        <span className="truncate">{lead.batchName}</span>
      </span>
    );
  }

  const icon =
    key === 'live_chat' ? (
      <MessageSquare size={11} className="shrink-0" />
    ) : key === 'inbound' ? (
      <PhoneIncoming size={11} className="shrink-0" />
    ) : null;

  return (
    <span
      className={`inline-flex items-center gap-1 text-[0.72rem] font-bold border px-2 py-0.5 rounded-md ${meta.badgeClass} ${className}`}
    >
      {icon}
      <span>{key === 'manual' ? lead.source || meta.shortLabel : meta.shortLabel}</span>
    </span>
  );
}

/** Human PPC / Bot PPC marker for website leads (renders nothing for other leads). */
export function PpcOriginBadge({
  origin,
  className = '',
}: {
  origin?: string | null;
  className?: string;
}) {
  const meta = getPpcOriginMeta(origin);
  if (!meta || meta.key === 'unknown') return null;
  return (
    <span
      title={meta.key === 'human_ppc' ? 'Human LiveChat was live — AI voice agent calls this lead' : 'Michael (AI widget) was live'}
      className={`inline-flex items-center text-[0.68rem] font-bold border px-1.5 py-0.5 rounded-md ${meta.badgeClass} ${className}`}
    >
      {meta.label}
    </span>
  );
}

export default Badge;
