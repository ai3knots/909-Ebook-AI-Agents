import mongoose, { Schema, Document } from 'mongoose';
import { BRAND_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

export type NotificationType =
  | 'call_started'
  | 'call_completed'
  | 'call_failed'
  | 'call_scheduled'
  | 'call_retry_scheduled'
  | 'email_drafted'
  | 'email_sent'
  | 'ai_next_action'
  | 'system';

export type NotificationSeverity = 'info' | 'success' | 'warning' | 'error';

export interface INotification extends Document {
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  leadId?: string;
  callLogId?: string;
  chatId?: string;
  scheduleToken?: string;
  linkUrl?: string;
  metadata?: Record<string, any>;
  isRead: boolean;
  readAt?: Date;
  dedupeKey?: string;
  /** Brand workspace the notification belongs to. */
  brand?: BrandKey;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema: Schema = new Schema(
  {
    type: {
      type: String,
      enum: [
        'call_started',
        'call_completed',
        'call_failed',
        'call_scheduled',
        'call_retry_scheduled',
        'email_drafted',
        'email_sent',
        'ai_next_action',
        'system',
      ],
      required: true,
      index: true,
    },
    severity: {
      type: String,
      enum: ['info', 'success', 'warning', 'error'],
      default: 'info',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    leadId: { type: String, index: true },
    callLogId: { type: String },
    chatId: { type: String },
    scheduleToken: { type: String },
    linkUrl: { type: String },
    metadata: { type: Schema.Types.Mixed },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
    dedupeKey: { type: String, unique: true, sparse: true },
    brand: BRAND_SCHEMA_FIELD,
  },
  { timestamps: true }
);

// Auto-expire internal notifications after 30 days
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

const NotificationModel =
  mongoose.models.Notification ||
  mongoose.model<INotification>('Notification', NotificationSchema);

export default NotificationModel as mongoose.Model<INotification>;

