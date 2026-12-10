import React from 'react';
import {
  isValidDatePreset,
  isValidNotificationModule,
  isValidReadFilter,
  type NotificationDatePreset,
  type NotificationModule,
  type NotificationReadFilter,
} from '@/lib/notificationMeta';
import { getActiveBrand } from '@/lib/activeBrand';
import { queryNotificationsPaginated } from '@/services/notifications/notificationQuery.service';
import NotificationsPageClient from './NotificationsPageClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Notifications Center | Studio CRM',
  description: 'Searchable, paginated automated activity feed with date and module-wise filters.',
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    module?: string;
    search?: string;
    datePreset?: string;
    readStatus?: string;
    page?: string;
  }>;
}) {
  const params = await searchParams;

  const initialModule: NotificationModule = isValidNotificationModule(params?.module)
    ? params.module
    : 'all';
  const initialDatePreset: NotificationDatePreset = isValidDatePreset(params?.datePreset)
    ? params.datePreset
    : 'all';
  const initialReadStatus: NotificationReadFilter = isValidReadFilter(params?.readStatus)
    ? params.readStatus
    : 'all';
  const initialSearch = typeof params?.search === 'string' ? params.search.trim() : '';
  const initialPage = Math.max(parseInt(params?.page || '1', 10) || 1, 1);

  const initialData = await queryNotificationsPaginated({
    module: initialModule,
    search: initialSearch,
    datePreset: initialDatePreset,
    readStatus: initialReadStatus,
    page: initialPage,
    pageSize: 100,
    brand: await getActiveBrand(),
  });

  return (
    <NotificationsPageClient
      initialData={initialData}
      initialModule={initialModule}
      initialSearch={initialSearch}
      initialDatePreset={initialDatePreset}
      initialReadStatus={initialReadStatus}
    />
  );
}
