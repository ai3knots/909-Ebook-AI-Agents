import mongoose, { Schema, Document } from 'mongoose';
import { BRAND_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

/**
 * Guaranteed delivery for the voice agent's plan emails: every send is logged here, and every failed one is
 * retried by a background job until it goes out (or a person is alerted).
 */
export type EmailOutboxStatus = 'pending' | 'sent' | 'gave_up';

export interface IEmailOutbox extends Document {
  kind: 'proposal';
  to: string;
  /** The exact send_email tool body. */
  payload: Record<string, any>;
  status: EmailOutboxStatus;
  /** Where the failure was seen: the email route itself, or the post-call scan of the transcript. */
  source: 'route' | 'post_call' | 'sent_log';
  conversationId?: string;
  attempts: number;
  lastError?: string;
  nextAttemptAt?: Date;
  sentAt?: Date;
  refId?: string;
  alertedAt?: Date;
  dedupeKey?: string;
  /** Brand whose mailbox sends this email (retries reuse it). */
  brand?: BrandKey;
  createdAt: Date;
  updatedAt: Date;
}

const EmailOutboxSchema = new Schema<IEmailOutbox>(
  {
    kind: { type: String, enum: ['proposal'], default: 'proposal' },
    to: { type: String, required: true, index: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'sent', 'gave_up'], required: true, index: true },
    source: { type: String, enum: ['route', 'post_call', 'sent_log'], required: true },
    conversationId: { type: String },
    attempts: { type: Number, default: 0 },
    lastError: { type: String },
    nextAttemptAt: { type: Date, index: true },
    sentAt: { type: Date },
    refId: { type: String },
    alertedAt: { type: Date },
    dedupeKey: { type: String, unique: true, sparse: true },
    brand: BRAND_SCHEMA_FIELD,
  },
  { timestamps: true }
);

export default (mongoose.models.EmailOutbox as mongoose.Model<IEmailOutbox>) ||
  mongoose.model<IEmailOutbox>('EmailOutbox', EmailOutboxSchema);
