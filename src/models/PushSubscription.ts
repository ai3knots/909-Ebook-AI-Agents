import mongoose, { Schema, Document } from 'mongoose';
import { USER_BRANDS_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

/**
 * One browser (or device) that agreed to receive Web Push alerts from the dashboard.
 * `brands` is the user's workspace access when the browser last registered, so a push for a
 * brand reaches only the browsers of users who may open that workspace.
 */
export interface IPushSubscription extends Document {
  userId: string;
  brands: BrandKey[];
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  lastSeenAt: Date;
  createdAt: Date;
}

const PushSubscriptionSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    brands: USER_BRANDS_SCHEMA_FIELD,
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

PushSubscriptionSchema.index({ brands: 1 });

const PushSubscriptionModel =
  mongoose.models.PushSubscription ||
  mongoose.model<IPushSubscription>('PushSubscription', PushSubscriptionSchema);

export default PushSubscriptionModel as mongoose.Model<IPushSubscription>;
