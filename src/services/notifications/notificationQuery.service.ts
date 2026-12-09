import connectDB from '@/lib/mongodb';
import { brandFilter } from '@/lib/shared';
import type { BrandKey } from '@/lib/brands';
import NotificationModel, { type NotificationType } from '@/models/Notification';
import {
  getNotificationModuleTypes,
  isValidDatePreset,
  isValidNotificationModule,
  isValidReadFilter,
  resolveModuleForType,
  type NotificationDatePreset,
  type NotificationModule,
  type NotificationModuleCounts,
  type NotificationReadFilter,
  type SerializedNotification,
} from '@/lib/notificationMeta';

export interface NotificationQueryParams {
  module?: NotificationModule;
  search?: string;
  datePreset?: NotificationDatePreset;
  dateFrom?: string;
  dateTo?: string;
  readStatus?: NotificationReadFilter;
  page?: number;
  pageSize?: number;
  /** Dashboard workspace; only this brand's notifications are counted and listed. */
  brand?: BrandKey;
}

export interface PaginatedNotificationsResult {
  notifications: SerializedNotification[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  unreadCount: number;
  moduleCounts: NotificationModuleCounts;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateBound(raw: string | undefined, endOfDay: boolean): Date | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return null;
  const [y, m, d] = raw.trim().split('-').map(Number);
  const date = endOfDay
    ? new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999))
    : new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

function buildDateFilter(
  datePreset: NotificationDatePreset,
  dateFrom?: string,
  dateTo?: string
): Record<string, Date> | null {
  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );

  switch (datePreset) {
    case 'today':
      return { $gte: startOfToday };
    case 'yesterday': {
      const startYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);
      const endYesterday = new Date(startOfToday.getTime() - 1);
      return { $gte: startYesterday, $lte: endYesterday };
    }
    case '7d':
      return { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) };
    case '30d':
      return { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) };
    case 'custom': {
      const range: Record<string, Date> = {};
      const gte = parseDateBound(dateFrom, false);
      const lte = parseDateBound(dateTo, true);
      if (gte) range.$gte = gte;
      if (lte) range.$lte = lte;
      return Object.keys(range).length > 0 ? range : null;
    }
    default:
      return null;
  }
}

function buildBaseFilter(params: {
  search: string;
  datePreset: NotificationDatePreset;
  dateFrom?: string;
  dateTo?: string;
  readStatus: NotificationReadFilter;
}): Record<string, unknown> {
  const query: Record<string, unknown> = {};

  if (params.readStatus === 'unread') query.isRead = false;
  if (params.readStatus === 'read') query.isRead = true;

  const dateRange = buildDateFilter(params.datePreset, params.dateFrom, params.dateTo);
  if (dateRange) query.createdAt = dateRange;

  if (params.search) {
    const regex = new RegExp(escapeRegex(params.search), 'i');
    query.$or = [{ title: regex }, { message: regex }, { type: regex }, { linkUrl: regex }];
  }

  return query;
}

function serializeNotification(doc: Record<string, any>): SerializedNotification {
  return {
    _id: String(doc._id),
    type: doc.type,
    severity: doc.severity || 'info',
    title: doc.title || '',
    message: doc.message || '',
    leadId: doc.leadId || null,
    callLogId: doc.callLogId || null,
    chatId: doc.chatId || null,
    scheduleToken: doc.scheduleToken || null,
    linkUrl: doc.linkUrl || (doc.leadId ? `/leads/${doc.leadId}` : null),
    metadata: doc.metadata || null,
    isRead: Boolean(doc.isRead),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
  };
}

function buildModuleCounts(rows: Array<{ _id: NotificationType; count: number }>): NotificationModuleCounts {
  const counts: NotificationModuleCounts = {
    all: 0,
    calls: 0,
    scheduled: 0,
    emails: 0,
    ai: 0,
    system: 0,
  };
  for (const row of rows) {
    const mod = resolveModuleForType(row._id);
    counts[mod] += row.count;
    counts.all += row.count;
  }
  return counts;
}

/**
 * Queries notifications with server-side pagination (default 100/page),
 * search, date presets/range, module-wise filter, and read status filter.
 */
export async function queryNotificationsPaginated(
  rawParams: NotificationQueryParams = {}
): Promise<PaginatedNotificationsResult> {
  await connectDB();

  const activeModule: NotificationModule = isValidNotificationModule(rawParams.module)
    ? rawParams.module
    : 'all';
  const datePreset: NotificationDatePreset = isValidDatePreset(rawParams.datePreset)
    ? rawParams.datePreset
    : 'all';
  const readStatus: NotificationReadFilter = isValidReadFilter(rawParams.readStatus)
    ? rawParams.readStatus
    : 'all';
  const search = typeof rawParams.search === 'string' ? rawParams.search.trim().slice(0, 120) : '';
  const pageSize = Math.min(Math.max(Number(rawParams.pageSize) || 100, 1), 200);
  const requestedPage = Math.max(Number(rawParams.page) || 1, 1);

  const scope = rawParams.brand ? brandFilter(rawParams.brand) : {};
  const baseFilter = buildBaseFilter({
    search,
    datePreset,
    dateFrom: rawParams.dateFrom,
    dateTo: rawParams.dateTo,
    readStatus,
  });
  Object.assign(baseFilter, scope);

  const fullQuery: Record<string, unknown> = { ...baseFilter };
  if (activeModule !== 'all') {
    fullQuery.type = { $in: getNotificationModuleTypes(activeModule) };
  }

  const [totalCount, unreadCount, typeBreakdown] = await Promise.all([
    NotificationModel.countDocuments(fullQuery),
    NotificationModel.countDocuments({ isRead: false, ...scope }),
    NotificationModel.aggregate<{ _id: NotificationType; count: number }>([
      { $match: baseFilter },
      { $group: { _id: '$type', count: { $sum: 1 } } },
    ]),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);
  const skip = (safePage - 1) * pageSize;

  const docs = await NotificationModel.find(fullQuery)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(pageSize)
    .lean();

  return {
    notifications: (docs as Record<string, any>[]).map(serializeNotification),
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
    unreadCount,
    moduleCounts: buildModuleCounts(typeBreakdown),
  };
}
