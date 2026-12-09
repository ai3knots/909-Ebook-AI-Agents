'use client';

import React from 'react';
import Link from 'next/link';
import {
  Bell,
  PhoneCall,
  PhoneMissed,
  CalendarClock,
  Mail,
  Sparkles,
  Info,
  ExternalLink,
  Check,
} from 'lucide-react';
import { EmptyState } from '@/components/ui';
import {
  formatNotificationExactTime,
  formatNotificationRelativeTime,
  getNotificationBadgeMeta,
  type NotificationIconKey,
  type SerializedNotification,
} from '@/lib/notificationMeta';

interface NotificationListCardProps {
  items: SerializedNotification[];
  isLoading: boolean;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  onMarkRead: (id: string) => void;
}

const ICON_MAP: Record<NotificationIconKey, React.ComponentType<{ className?: string }>> = {
  phone_call: PhoneCall,
  phone_missed: PhoneMissed,
  calendar_clock: CalendarClock,
  mail: Mail,
  sparkles: Sparkles,
  info: Info,
};

export default function NotificationListCard({
  items,
  isLoading,
  hasActiveFilters,
  onClearFilters,
  onMarkRead,
}: NotificationListCardProps) {
  if (items.length === 0 && !isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs">
        <EmptyState
          icon={<Bell className="w-5 h-5" />}
          title={hasActiveFilters ? 'No notifications match your filters' : 'No notifications yet'}
          description={
            hasActiveFilters
              ? 'Try adjusting your module, date range, read status, or search keyword.'
              : 'Automated calls, scheduled retries, email drafts, and AI actions will appear here.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={onClearFilters}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Clear All Filters
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100 transition-opacity ${
        isLoading ? 'opacity-60' : 'opacity-100'
      }`}
    >
      {items.map((item) => {
        const style = getNotificationBadgeMeta(item.type);
        const Icon = ICON_MAP[style.iconKey];

        return (
          <div
            key={item._id}
            className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-start gap-3 transition-colors ${
              !item.isRead ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'bg-white hover:bg-slate-50/70'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${style.badge}`}
            >
              <Icon className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${style.badge}`}
                  >
                    {style.label}
                  </span>
                  {!item.isRead && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      Unread
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
                  <span>{formatNotificationRelativeTime(item.createdAt)}</span>
                  <span className="text-slate-300">•</span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatNotificationExactTime(item.createdAt)}
                  </span>
                </div>
              </div>

              <h3 className="text-sm font-extrabold text-slate-900 leading-snug">{item.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {item.message}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {item.linkUrl && (
                  <Link
                    href={item.linkUrl}
                    onClick={() => {
                      if (!item.isRead) onMarkRead(item._id);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                  >
                    <span>Open record</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}

                {!item.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(item._id)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark read</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
