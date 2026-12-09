import mongoose, { Schema, Document } from 'mongoose';

/**
 * Single settings document (key: "followup_settings") holding runtime overrides
 * for the follow-up feature. Fields are intentionally left without defaults:
 * an unset field means "use the env / built-in default" (see lib/followUp/config.ts).
 */
export interface IFollowUpSettings extends Document {
  key: string;
  mode?: 'dry_run' | 'draft' | 'auto';
  messengerEnabled?: boolean;
  instagramEnabled?: boolean;
  unseenAfterHours?: number;
  seenAfterHours?: number;
  messagingWindowHours?: number;
  windowMarginMinutes?: number;
  reviewBufferMinutes?: number;
  maxFollowUps?: number;
  readReceiptsSince?: Date;
  sendWindowStartHour?: number;
  sendWindowEndHour?: number;
  timeZone?: string;
  maxSendsPerRun?: number;
  maxSendsPerDay?: number;
  excludeVoiceCallLeads?: boolean;
  allowlistPsids?: string[];
  goLiveAt?: Date;
  recentAdminReplyHours?: number;
  circuitOpen?: boolean;
  circuitReason?: string;
  circuitOpenedAt?: Date;
  consecutiveFailures?: number;
  lastHourAutoSendEnabled?: boolean;
  lastHourWindowMinutes?: number;
  createdAt: Date;
  updatedAt: Date;
}

const FollowUpSettingsSchema: Schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    mode: { type: String, enum: ['dry_run', 'draft', 'auto'] },
    messengerEnabled: { type: Boolean },
    instagramEnabled: { type: Boolean },
    unseenAfterHours: { type: Number },
    seenAfterHours: { type: Number },
    messagingWindowHours: { type: Number },
    windowMarginMinutes: { type: Number },
    reviewBufferMinutes: { type: Number },
    maxFollowUps: { type: Number },
    readReceiptsSince: { type: Date },
    sendWindowStartHour: { type: Number },
    sendWindowEndHour: { type: Number },
    timeZone: { type: String },
    maxSendsPerRun: { type: Number },
    maxSendsPerDay: { type: Number },
    excludeVoiceCallLeads: { type: Boolean },
    allowlistPsids: { type: [String] },
    goLiveAt: { type: Date },
    recentAdminReplyHours: { type: Number },
    circuitOpen: { type: Boolean },
    circuitReason: { type: String },
    circuitOpenedAt: { type: Date },
    consecutiveFailures: { type: Number },
    lastHourAutoSendEnabled: { type: Boolean },
    lastHourWindowMinutes: { type: Number },
  },
  { timestamps: true }
);

const FollowUpSettingsModel =
  mongoose.models.FollowUpSettings ||
  mongoose.model<IFollowUpSettings>('FollowUpSettings', FollowUpSettingsSchema);
export default FollowUpSettingsModel as mongoose.Model<IFollowUpSettings>;
