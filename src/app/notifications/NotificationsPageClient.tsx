'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, PaginationBar } from '@/components/ui';
import type {
  NotificationDatePreset,
  NotificationModule,
  NotificationReadFilter,
} from '@/lib/notificationMeta';
import type { PaginatedNotificationsResult } from '@/services/notifications/notificationQuery.service';
import NotificationsFilterBar from './components/NotificationsFilterBar';
import NotificationListCard from './components/NotificationListCard';

interface NotificationsPageClientProps {
  initialData: PaginatedNotificationsResult;
  initialModule: NotificationModule;
  initialSearch: string;
  initialDatePreset: NotificationDatePreset;
  initialReadStatus: NotificationReadFilter;
}

export default function NotificationsPageClient({
  initialData,
  initialModule,
  initialSearch,
  initialDatePreset,
  initialReadStatus,
}: NotificationsPageClientProps) {
  const [data, setData] = useState<PaginatedNotificationsResult>(initialData);
  const [activeModule, setActiveModule] = useState<NotificationModule>(initialModule);
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [datePreset, setDatePreset] = useState<NotificationDatePreset>(initialDatePreset);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [readStatus, setReadStatus] = useState<NotificationReadFilter>(initialReadStatus);
  const [page, setPage] = useState(initialData.page);
  const [pageSize, setPageSize] = useState(initialData.pageSize);
  const [isLoading, setIsLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const isFirstRenderRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchPage = useCallback(
    async (opts?: { silent?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (!opts?.silent) setIsLoading(true);
      try {
        const qs = new URLSearchParams({
          module: activeModule,
          datePreset,
          readStatus,
          page: String(page),
          pageSize: String(pageSize),
        });
        if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
        if (datePreset === 'custom' && dateFrom) qs.set('dateFrom', dateFrom);
        if (datePreset === 'custom' && dateTo) qs.set('dateTo', dateTo);

        const res = await fetch(`/api/notifications?${qs.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Failed to load notifications');
        const json = await res.json();
        if (json?.success) {
          setData({
            notifications: json.notifications || [],
            totalCount: json.totalCount ?? 0,
            page: json.page ?? page,
            pageSize: json.pageSize ?? pageSize,
            totalPages: json.totalPages ?? 1,
            unreadCount: json.unreadCount ?? 0,
            moduleCounts: json.moduleCounts || initialData.moduleCounts,
          });
        }
      } catch (err: unknown) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          toast.error('Could not refresh notifications.');
        }
      } finally {
        if (!opts?.silent) setIsLoading(false);
      }
    },
    [
      activeModule,
      debouncedSearch,
      datePreset,
      dateFrom,
      dateTo,
      readStatus,
      page,
      pageSize,
      initialData.moduleCounts,
    ]
  );

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    fetchPage();
  }, [fetchPage]);

  const handleMarkRead = async (id: string) => {
    setData((prev) => ({
      ...prev,
      unreadCount: Math.max(0, prev.unreadCount - 1),
      notifications: prev.notifications.map((n) =>
        n._id === id ? { ...n, isRead: true } : n
      ),
    }));
    await fetch('/api/notifications/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    window.dispatchEvent(new Event('notifications:changed'));
  };

  const handleMarkAllRead = async () => {
    if (markingAll || data.unreadCount === 0) return;
    setMarkingAll(true);
    try {
      const res = await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      });
      if (res.ok) {
        setData((prev) => ({
          ...prev,
          unreadCount: 0,
          notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
        }));
        window.dispatchEvent(new Event('notifications:changed'));
        toast.success('All notifications marked as read.');
      }
    } finally {
      setMarkingAll(false);
    }
  };

  const hasActiveFilters = Boolean(
    activeModule !== 'all' ||
      search.trim() ||
      datePreset !== 'all' ||
      readStatus !== 'all'
  );

  const handleClearFilters = () => {
    setActiveModule('all');
    setSearch('');
    setDebouncedSearch('');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setReadStatus('all');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 text-white flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Notifications Center
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-slate-100 text-slate-700 border border-slate-200">
                {data.totalCount.toLocaleString()} total
              </span>
              {data.unreadCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                  {data.unreadCount.toLocaleString()} unread
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Full automated activity history across Calls, Scheduled Retries, Emails, and AI Actions.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => fetchPage()}
            loading={isLoading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
          {data.unreadCount > 0 && (
            <Button
              variant="primary"
              size="sm"
              onClick={handleMarkAllRead}
              loading={markingAll}
              loadingText="Marking..."
              leftIcon={<CheckCheck className="w-3.5 h-3.5" />}
            >
              Mark All Read
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <NotificationsFilterBar
        activeModule={activeModule}
        onModuleChange={(mod) => {
          setActiveModule(mod);
          setPage(1);
        }}
        moduleCounts={data.moduleCounts}
        search={search}
        onSearchChange={setSearch}
        datePreset={datePreset}
        onDatePresetChange={(preset) => {
          setDatePreset(preset);
          setPage(1);
        }}
        dateFrom={dateFrom}
        onDateFromChange={(v) => {
          setDateFrom(v);
          setPage(1);
        }}
        dateTo={dateTo}
        onDateToChange={(v) => {
          setDateTo(v);
          setPage(1);
        }}
        readStatus={readStatus}
        onReadStatusChange={(v) => {
          setReadStatus(v);
          setPage(1);
        }}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={handleClearFilters}
      />

      {/* Notification List */}
      <NotificationListCard
        items={data.notifications}
        isLoading={isLoading}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={handleClearFilters}
        onMarkRead={handleMarkRead}
      />

      {/* Server-side Pagination Bar (default 100/page) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs px-4 pb-4">
        <PaginationBar
          page={data.page}
          pageSize={pageSize}
          totalCount={data.totalCount}
          totalPages={data.totalPages}
          itemLabel="notifications"
          pageSizeOptions={[25, 50, 100, 200]}
          isLoading={isLoading}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}
