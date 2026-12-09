import mongoose, { Schema, Document, Model } from 'mongoose';
import { BRAND_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

export type EmailDirection = 'inbound' | 'outbound' | 'draft';
export type EmailStatus = 'unread' | 'read' | 'replied' | 'pending_approval' | 'sent' | 'dismissed';

export interface IEmailParticipant {
  name?: string;
  address: string;
}

export interface IEmailAttachment {
  filename: string;
  contentType: string;
  size: number;
  url: string;
  localPath?: string;
  contentDisposition?: string;
  cid?: string;
}

export interface IEmailMessage extends Document {
  messageId: string;
  threadId: string;
  inReplyTo?: string;
  references?: string[];
  leadId?: mongoose.Types.ObjectId;
  /** Brand mailbox the message belongs to. Missing = default brand (mps in this project). */
  brand?: BrandKey;
  direction: EmailDirection;
  status: EmailStatus;
  from: IEmailParticipant;
  to: IEmailParticipant[];
  cc?: IEmailParticipant[];
  replyTo?: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  snippet: string;
  attachments?: IEmailAttachment[];
  scenario?: string;
  callScheduledState?: 'scheduled' | 'not_scheduled';
  scheduledTimeText?: string;
  sentBy?: 'human_approved' | 'alex_auto' | 'manual_general' | 'client_reply';
  imapUid?: number;
  imapSeq?: number;
  sentAt?: Date;
  receivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const EmailParticipantSchema = new Schema(
  {
    name: { type: String, trim: true },
    address: { type: String, required: true, lowercase: true, trim: true },
  },
  { _id: false }
);

const EmailAttachmentSchema = new Schema(
  {
    filename: { type: String, required: true, trim: true },
    contentType: { type: String, default: 'application/octet-stream' },
    size: { type: Number, default: 0 },
    url: { type: String, required: true },
    localPath: { type: String },
    contentDisposition: { type: String },
    cid: { type: String },
  },
  { _id: false }
);

const EmailMessageSchema = new Schema<IEmailMessage>(
  {
    messageId: { type: String, required: true, unique: true, index: true },
    threadId: { type: String, required: true, index: true },
    inReplyTo: { type: String, index: true },
    references: [{ type: String }],
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', index: true },
    brand: BRAND_SCHEMA_FIELD,
    direction: {
      type: String,
      enum: ['inbound', 'outbound', 'draft'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['unread', 'read', 'replied', 'pending_approval', 'sent', 'dismissed'],
      default: 'unread',
      index: true,
    },
    from: { type: EmailParticipantSchema, required: true },
    to: { type: [EmailParticipantSchema], required: true },
    cc: { type: [EmailParticipantSchema], default: [] },
    replyTo: { type: String, trim: true },
    subject: { type: String, default: '(No Subject)', trim: true },
    textBody: { type: String, default: '' },
    htmlBody: { type: String, default: '' },
    snippet: { type: String, default: '' },
    attachments: { type: [EmailAttachmentSchema], default: [] },
    scenario: { type: String },
    callScheduledState: { type: String, enum: ['scheduled', 'not_scheduled'] },
    scheduledTimeText: { type: String },
    sentBy: { type: String },
    imapUid: { type: Number, index: true },
    imapSeq: { type: Number },
    sentAt: { type: Date, index: true },
    receivedAt: { type: Date, index: true },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for fast querying in Inbox, Sent, and Lead views
EmailMessageSchema.index({ leadId: 1, sentAt: -1 });
EmailMessageSchema.index({ threadId: 1, sentAt: 1 });
EmailMessageSchema.index({ direction: 1, status: 1, sentAt: -1 });
EmailMessageSchema.index({ 'from.address': 1, sentAt: -1 });

export const EmailMessage: Model<IEmailMessage> =
  mongoose.models.EmailMessage || mongoose.model<IEmailMessage>('EmailMessage', EmailMessageSchema);

export default EmailMessage;

