'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  Bell,
  PhoneCall,
  PhoneMissed,
  CalendarClock,
  Mail,
  Sparkles,
  Info,
  CheckCheck,
  X,
  ExternalLink,
  ArrowRight,
} from 'lucide-react';
import {
  formatNotificationRelativeTime,
  getNotificationBadgeMeta,
  NOTIFICATION_MODULES,
  type NotificationIconKey,
  type NotificationModule,
  type SerializedNotification,
} from '@/lib/notificationMeta';

export type NotificationItem = SerializedNotification;

const DROPDOWN_LIMIT = 20;

const ICON_MAP: Record<NotificationIconKey, React.ComponentType<{ className?: string }>> = {
  phone_call: PhoneCall,
  phone_missed: PhoneMissed,
  calendar_clock: CalendarClock,
  mail: Mail,
  sparkles: Sparkles,
  info: Info,
};

export default function NotificationBell() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationModule>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  const fetchNotifications = useCallback(async (activeFilter: NotificationModule) => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch(
        `/api/notifications?module=${activeFilter}&page=1&pageSize=${DROPDOWN_LIMIT}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (!data?.success) return;

      const fetched: NotificationItem[] = Array.isArray(data.notifications)
        ? data.notifications.slice(0, DROPDOWN_LIMIT)
        : [];

      if (initialLoadedRef.current && activeFilter === 'all') {
        const brandNew = fetched.filter(
          (n) => !n.isRead && !seenIdsRef.current.has(n._id)
        );
        if (brandNew.length > 0) {
          const top = brandNew[0];
          toast(top.title, {
            icon: top.severity === 'error' ? '⚠️' : top.severity === 'warning' ? '⏰' : '🔔',
            duration: 4500,
          });
        }
      }

      fetched.forEach((n) => seenIdsRef.current.add(n._id));
      initialLoadedRef.current = true;
      setItems(fetched);
      setTotalCount(typeof data.totalCount === 'number' ? data.totalCount : fetched.length);
      setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch {
      // Ignore network hiccup
    }
  }, []);

  useEffect(() => {
    fetchNotifications(filter);
    const timer = setInterval(() => fetchNotifications(filter), 10_000);
    const onCustomRefresh = () => fetchNotifications(filter);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') fetchNotifications(filter);
    };
    window.addEventListener('notifications:changed', onCustomRefresh);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener('notifications:changed', onCustomRefresh);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [filter, fetchNotifications]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item._id }),
      }).catch(() => null);
    }

    if (item.linkUrl) {
      setIsOpen(false);
      router.push(item.linkUrl);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      window.dispatchEvent(new Event('notifications:changed'));
    } finally {
      setMarkingAll(false);
    }
  };

  const seeMoreHref = filter === 'all' ? '/notifications' : `/notifications?module=${filter}`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          fetchNotifications(filter);
        }}
        title="Automated System Notifications"
        className="relative p-2 rounded-xl text-slate-600 hover:text-amber-700 bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-amber-200 transition-all cursor-pointer"
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-amber-600' : ''}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed sm:absolute right-2 sm:right-0 top-[62px] sm:top-full sm:mt-2 w-[calc(100vw-1rem)] sm:w-[410px] max-h-[78vh] bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-amber-600" />
                Automated Activity Feed
              </h3>
              <p className="text-[11px] text-slate-500">
                Latest {DROPDOWN_LIMIT} updates • Calls, retries, AI &amp; emails
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={markingAll}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3 h-3 text-emerald-600" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                aria-label="Close notifications"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Module Filter Tabs */}
          <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-1 overflow-x-auto bg-white shrink-0">
            {NOTIFICATION_MODULES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setFilter(m.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  filter === m.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>

          {/* Latest 20 Notification Items */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400">
                <Bell className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p className="text-xs font-bold text-slate-600">No notifications yet</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Automated calls, retries, and AI decisions appear here in real time.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const style = getNotificationBadgeMeta(item.type);
                const Icon = ICON_MAP[style.iconKey];
                return (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleMarkRead(item)}
                    className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-3 cursor-pointer ${
                      !item.isRead ? 'bg-amber-50/45' : 'bg-white'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${style.badge}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider border ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          {formatNotificationRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs font-extrabold text-slate-900 leading-snug flex items-center gap-1.5">
                        {!item.isRead && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                        )}
                        <span className="truncate">{item.title}</span>
                      </p>

                      <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                        {item.message}
                      </p>

                      {item.linkUrl && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 pt-0.5">
                          Open record <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Sticky Footer: See More -> /notifications */}
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-slate-500">
              {totalCount > items.length
                ? `Showing latest ${items.length} of ${totalCount.toLocaleString()}`
                : `${totalCount.toLocaleString()} notification${totalCount === 1 ? '' : 's'}`}
            </span>
            <Link
              href={seeMoreHref}
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-amber-600 text-white text-[11px] font-extrabold transition-colors"
            >
              <span>See more</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
