import type { NotificationSeverity, NotificationType } from '@/models/Notification';

export type NotificationModule = 'all' | 'calls' | 'scheduled' | 'emails' | 'ai' | 'system';

export type NotificationDatePreset = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

export type NotificationReadFilter = 'all' | 'unread' | 'read';

export type NotificationIconKey =
  | 'phone_call'
  | 'phone_missed'
  | 'calendar_clock'
  | 'mail'
  | 'sparkles'
  | 'info';

export interface SerializedNotification {
  _id: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  leadId?: string | null;
  callLogId?: string | null;
  chatId?: string | null;
  scheduleToken?: string | null;
  linkUrl?: string | null;
  metadata?: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export type NotificationModuleCounts = Record<NotificationModule, number>;

export interface NotificationModuleMeta {
  id: NotificationModule;
  label: string;
  shortLabel: string;
  types: NotificationType[];
}

export const NOTIFICATION_MODULES: NotificationModuleMeta[] = [
  { id: 'all', label: 'All Modules', shortLabel: 'All', types: [] },
  {
    id: 'calls',
    label: 'Calls',
    shortLabel: 'Calls',
    types: ['call_started', 'call_completed', 'call_failed'],
  },
  {
    id: 'scheduled',
    label: 'Scheduled & Retries',
    shortLabel: 'Scheduled',
    types: ['call_scheduled', 'call_retry_scheduled'],
  },
  {
    id: 'emails',
    label: 'Emails',
    shortLabel: 'Emails',
    types: ['email_drafted', 'email_sent'],
  },
  {
    id: 'ai',
    label: 'AI Actions',
    shortLabel: 'AI Actions',
    types: ['ai_next_action'],
  },
  {
    id: 'system',
    label: 'System',
    shortLabel: 'System',
    types: ['system'],
  },
];

export const NOTIFICATION_DATE_PRESETS: Array<{ id: NotificationDatePreset; label: string }> = [
  { id: 'all', label: 'All Dates' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'custom', label: 'Custom Range' },
];

export function isValidNotificationModule(value: unknown): value is NotificationModule {
  return (
    value === 'all' ||
    value === 'calls' ||
    value === 'scheduled' ||
    value === 'emails' ||
    value === 'ai' ||
    value === 'system'
  );
}

export function isValidDatePreset(value: unknown): value is NotificationDatePreset {
  return (
    value === 'all' ||
    value === 'today' ||
    value === 'yesterday' ||
    value === '7d' ||
    value === '30d' ||
    value === 'custom'
  );
}

export function isValidReadFilter(value: unknown): value is NotificationReadFilter {
  return value === 'all' || value === 'unread' || value === 'read';
}

export function getNotificationModuleTypes(module: NotificationModule): NotificationType[] {
  const found = NOTIFICATION_MODULES.find((m) => m.id === module);
  return found ? found.types : [];
}

export function resolveModuleForType(type: NotificationType): NotificationModule {
  for (const mod of NOTIFICATION_MODULES) {
    if (mod.id !== 'all' && mod.types.includes(type)) return mod.id;
  }
  return 'system';
}

export function getNotificationBadgeMeta(type: NotificationType): {
  iconKey: NotificationIconKey;
  badge: string;
  label: string;
} {
  switch (type) {
    case 'call_failed':
      return {
        iconKey: 'phone_missed',
        badge: 'bg-rose-100 text-rose-700 border-rose-200',
        label: 'Call Failed',
      };
    case 'call_retry_scheduled':
    case 'call_scheduled':
      return {
        iconKey: 'calendar_clock',
        badge: 'bg-amber-100 text-amber-800 border-amber-200',
        label: type === 'call_retry_scheduled' ? 'Auto-Retry (+3h)' : 'Scheduled',
      };
    case 'call_started':
    case 'call_completed':
      return {
        iconKey: 'phone_call',
        badge:
          type === 'call_completed'
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : 'bg-sky-100 text-sky-800 border-sky-200',
        label: type === 'call_completed' ? 'Call Completed' : 'Calling',
      };
    case 'email_drafted':
    case 'email_sent':
      return {
        iconKey: 'mail',
        badge:
          type === 'email_sent'
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : 'bg-indigo-100 text-indigo-800 border-indigo-200',
        label: type === 'email_sent' ? 'Email Sent' : 'Email Drafted',
      };
    case 'ai_next_action':
      return {
        iconKey: 'sparkles',
        badge: 'bg-violet-100 text-violet-800 border-violet-200',
        label: 'AI Action',
      };
    default:
      return {
        iconKey: 'info',
        badge: 'bg-slate-100 text-slate-700 border-slate-200',
        label: 'System',
      };
  }
}

export function formatNotificationRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatNotificationExactTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
