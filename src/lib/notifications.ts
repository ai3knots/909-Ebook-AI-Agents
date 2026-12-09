import connectDB from '@/lib/mongodb';
import NotificationModel, {
  NotificationSeverity,
  NotificationType,
} from '@/models/Notification';
import type { BrandKey } from '@/lib/brands';
import { brandFilter } from '@/lib/shared';

export interface CreateSystemNotificationInput {
  type: NotificationType;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  leadId?: string;
  callLogId?: string;
  chatId?: string;
  scheduleToken?: string;
  linkUrl?: string;
  metadata?: Record<string, any>;
  dedupeKey?: string;
  /** Brand workspace that should see this notification (default brand when omitted). */
  brand?: BrandKey;
}

/**
 * Persists an internal CRM notification whenever an automated system action occurs.
 * Idempotent when `dedupeKey` is supplied and never throws into callers.
 */
export async function createSystemNotification(
  input: CreateSystemNotificationInput
): Promise<{ created: boolean; id?: string }> {
  try {
    if (!input.title?.trim() || !input.message?.trim()) {
      return { created: false };
    }

    await connectDB();

    const doc: Record<string, any> = {
      type: input.type,
      severity: input.severity || 'info',
      title: input.title.trim(),
      message: input.message.trim(),
      isRead: false,
    };

    if (input.leadId) doc.leadId = String(input.leadId);
    if (input.callLogId) doc.callLogId = String(input.callLogId);
    if (input.chatId) doc.chatId = String(input.chatId);
    if (input.scheduleToken) doc.scheduleToken = String(input.scheduleToken);
    if (input.linkUrl) doc.linkUrl = input.linkUrl;
    if (input.metadata) doc.metadata = input.metadata;
    if (input.brand) doc.brand = input.brand;

    if (input.dedupeKey && input.dedupeKey.trim()) {
      const cleanKey = input.dedupeKey.trim();
      doc.dedupeKey = cleanKey;
      const existing = await NotificationModel.findOne({ dedupeKey: cleanKey })
        .select('_id')
        .lean();
      if (existing) {
        return { created: false, id: String(existing._id) };
      }

      try {
        const created = await NotificationModel.create(doc);
        return { created: true, id: String(created._id) };
      } catch (dupErr: any) {
        if (dupErr?.code === 11000) {
          return { created: false };
        }
        throw dupErr;
      }
    }

    const created = await NotificationModel.create(doc);
    return { created: true, id: String(created._id) };
  } catch (err: any) {
    console.warn('⚠️ [Notification] Non-blocking write error:', err?.message || err);
    return { created: false };
  }
}

export async function listSystemNotifications(options?: {
  filter?: 'all' | 'calls' | 'scheduled' | 'emails' | 'ai';
  limit?: number;
}) {
  await connectDB();
  const limit = Math.min(Math.max(Number(options?.limit) || 30, 1), 100);
  const query: Record<string, any> = {};

  switch (options?.filter) {
    case 'calls':
      query.type = { $in: ['call_started', 'call_completed', 'call_failed'] };
      break;
    case 'scheduled':
      query.type = { $in: ['call_scheduled', 'call_retry_scheduled'] };
      break;
    case 'emails':
      query.type = { $in: ['email_drafted', 'email_sent'] };
      break;
    case 'ai':
      query.type = { $in: ['ai_next_action', 'call_completed'] };
      break;
    default:
      break;
  }

  const [notifications, unreadCount] = await Promise.all([
    NotificationModel.find(query).sort({ createdAt: -1 }).limit(limit).lean(),
    NotificationModel.countDocuments({ isRead: false }),
  ]);

  return {
    notifications: notifications.map((n: any) => ({
      _id: String(n._id),
      type: n.type,
      severity: n.severity,
      title: n.title,
      message: n.message,
      leadId: n.leadId || null,
      callLogId: n.callLogId || null,
      chatId: n.chatId || null,
      scheduleToken: n.scheduleToken || null,
      linkUrl: n.linkUrl || (n.leadId ? `/leads/${n.leadId}` : null),
      metadata: n.metadata || null,
      isRead: Boolean(n.isRead),
      createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
    })),
    unreadCount,
  };
}

export async function markNotificationsRead(params: { id?: string; markAll?: boolean; brand?: BrandKey }) {
  await connectDB();
  const now = new Date();
  const scope = params.brand ? brandFilter(params.brand) : {};
  if (params.markAll) {
    await NotificationModel.updateMany({ isRead: false, ...scope }, { $set: { isRead: true, readAt: now } });
    return { success: true };
  }
  if (params.id) {
    await NotificationModel.updateOne({ _id: params.id, ...scope }, { $set: { isRead: true, readAt: now } });
    return { success: true };
  }
  return { success: false };
}

