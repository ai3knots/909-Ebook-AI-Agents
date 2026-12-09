import { NextRequest, NextResponse } from 'next/server';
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

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    // Support both legacy ?filter= (Bell dropdown) and ?module= (/notifications page)
    const rawModule = searchParams.get('module') || searchParams.get('filter') || 'all';
    const activeModule: NotificationModule = isValidNotificationModule(rawModule)
      ? rawModule
      : 'all';

    const rawDatePreset = searchParams.get('datePreset') || 'all';
    const datePreset: NotificationDatePreset = isValidDatePreset(rawDatePreset)
      ? rawDatePreset
      : 'all';

    const rawReadStatus = searchParams.get('readStatus') || 'all';
    const readStatus: NotificationReadFilter = isValidReadFilter(rawReadStatus)
      ? rawReadStatus
      : 'all';

    const page = parseInt(searchParams.get('page') || '1', 10) || 1;
    const rawLimit = searchParams.get('pageSize') || searchParams.get('limit') || '100';
    const pageSize = parseInt(rawLimit, 10) || 100;

    const data = await queryNotificationsPaginated({
      module: activeModule,
      search: searchParams.get('search') || '',
      datePreset,
      dateFrom: searchParams.get('dateFrom') || undefined,
      dateTo: searchParams.get('dateTo') || undefined,
      readStatus,
      page,
      pageSize,
      brand: await getActiveBrand(),
    });

    return NextResponse.json({ success: true, ...data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load notifications';
    return NextResponse.json(
      {
        success: false,
        notifications: [],
        totalCount: 0,
        page: 1,
        pageSize: 100,
        totalPages: 1,
        unreadCount: 0,
        error: message,
      },
      { status: 500 }
    );
  }
}
