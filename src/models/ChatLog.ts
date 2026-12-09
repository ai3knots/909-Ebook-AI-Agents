import mongoose, { Schema, Document } from 'mongoose';
import { BRAND_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

export type ChatMessageRole = 'user' | 'agent' | 'admin' | 'system';

export interface IChatAttachment {
  type: 'image' | 'video' | 'audio' | 'file';
  url: string;
  name?: string;
  size?: number;
}

export interface IChatReaction {
  emoji: string;
  by: 'user' | 'admin';
  timestamp?: Date;
}

export interface IChatMessage {
  mid?: string;
  role: ChatMessageRole;
  content: string;
  attachments?: IChatAttachment[];
  reactions?: IChatReaction[];
  options?: string[];
  seen?: boolean;
  seenAt?: Date;
  deliverAt?: Date;
  timestamp?: Date;
}

export interface IFollowUpEmailDraft {
  status: 'none' | 'draft_ready' | 'sent' | 'dismissed';
  recipientEmail?: string;
  recipientName?: string;
  subject?: string;
  body?: string;
  advisorName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  ccEmail?: string;
  generatedBy?: 'llm_auto' | 'manual_regenerate';
  generatedAt?: Date;
  sentAt?: Date;
  sentBy?: string;
  error?: string;
}

export interface IChatLog extends Document {
  leadId?: mongoose.Types.ObjectId;
  elevenlabsConversationId?: string;
  senderPsid?: string;
  platform?: 'web' | 'messenger' | 'instagram';
  /** Brand (website) the chat came from; stamped once at creation. Missing = default brand (mps in this project). */
  brand?: BrandKey;
  messages?: IChatMessage[];
  chatStatus: string;
  chatSummary?: string;
  chatErrorReason?: string;
  chatOutcome?: string;
  chatType?: 'SMM' | 'Live';
  conversationStage?:
  | 'INITIAL_ENGAGEMENT'
  | 'QUALIFYING'
  | 'VALUE_CREATION'
  | 'CONTACT_CAPTURE'
  | 'PLANS'
  | 'SCHEDULING'
  | 'DISCOVERY_PACING'
  | 'CHILDREN_BOOK'
  | 'PACKAGE_PITCH'
  | 'OBJECTION_HANDLING'
  | 'CALL_SCHEDULING';
  followUpRequired?: boolean;
  followUpEmailDraft?: IFollowUpEmailDraft;
  agentEnabled?: boolean;
  ip?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  region?: string;
  regionCode?: string;
  postalCode?: string;
  fullAddress?: string;
  pageUrl?: string;
  pageTitle?: string;
  referrer?: string;
  visitCount?: number;
  stayDurationSeconds?: number;
  lastSeenAt?: Date;
  visitorLastSeenAt?: Date;
  adminLastSeenAt?: Date;
  lastCallTriggeredAt?: Date;
  widgetState?: 'opened' | 'minimized';
  pendingAiReply?: {
    replies?: string[];
    pendingText?: string;
    sendAt?: Date;
    durationSeconds?: number;
    advisorName?: string;
  };
  rawWebhookPayload?: any;
  /** Per-turn live chat flow trace (stage, contact-hook state, directive), newest last, capped. */
  stageTrace?: Array<{
    at: Date;
    userMessage?: string;
    stage?: string;
    serviceTrack?: string | null;
    intent?: string;
    topicKnown?: boolean;
    hookUnlocked?: boolean;
    unlockReason?: string;
    nextQuestion?: string;
    directive?: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const ChatLogSchema: Schema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead' },
    elevenlabsConversationId: { type: String },
    senderPsid: { type: String, index: true },
    lastCallTriggeredAt: { type: Date },
    platform: { type: String, enum: ['web', 'messenger', 'instagram'], default: 'web' },
    brand: BRAND_SCHEMA_FIELD,
    messages: [
      {
        mid: { type: String },
        role: { type: String, enum: ['user', 'agent', 'admin', 'system'], required: true },
        content: { type: String, required: true },
        attachments: [
          {
            _id: false,
            type: { type: String, default: 'image' },
            url: { type: String, required: true },
            name: { type: String },
            size: { type: Number },
          },
        ],
        reactions: [
          {
            _id: false,
            emoji: { type: String, required: true },
            by: { type: String, enum: ['user', 'admin'], default: 'user' },
            timestamp: { type: Date, default: Date.now },
          },
        ],
        options: [{ type: String }],
        seen: { type: Boolean, default: false },
        seenAt: { type: Date },
        deliverAt: { type: Date },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    chatStatus: { type: String, required: true, default: 'completed' },
    widgetState: { type: String, enum: ['opened', 'minimized'], default: 'opened' },
    pendingAiReply: {
      replies: [{ type: String }],
      pendingText: { type: String },
      sendAt: { type: Date },
      durationSeconds: { type: Number },
      advisorName: { type: String },
    },
    agentEnabled: { type: Boolean, default: true },
    visitorLastSeenAt: { type: Date },
    adminLastSeenAt: { type: Date },
    chatSummary: { type: String },
    chatErrorReason: { type: String },
    chatOutcome: { type: String },
    chatType: { type: String, enum: ['SMM', 'Live'], default: 'SMM' },
    conversationStage: {
      type: String,
      default: 'DISCOVERY_PACING',
    },
    followUpRequired: { type: Boolean, default: false },
    followUpEmailDraft: {
      status: {
        type: String,
        enum: ['none', 'draft_ready', 'sent', 'dismissed'],
        default: 'none',
      },
      recipientEmail: { type: String },
      recipientName: { type: String },
      subject: { type: String },
      body: { type: String },
      advisorName: { type: String, default: () => process.env.ADVISOR_NAME?.trim() || 'Alex' },
      advisorPhone: {
        type: String,
        default: () => (process.env.ADVISOR_PHONE || process.env.AGENT_PHONE_NUMBER || '').trim(),
      },
      advisorEmail: {
        type: String,
        default: () => (process.env.Email || process.env.SMTP_USER || '').trim(),
      },
      ccEmail: {
        type: String,
        default: () => (process.env.CC_EMAIL || '').trim(),
      },
      generatedBy: { type: String, enum: ['llm_auto', 'manual_regenerate'] },
      generatedAt: { type: Date },
      sentAt: { type: Date },
      sentBy: { type: String },
      error: { type: String },
    },
    ip: { type: String },
    country: { type: String },
    countryCode: { type: String },
    city: { type: String },
    region: { type: String },
    regionCode: { type: String },
    postalCode: { type: String },
    fullAddress: { type: String },
    pageUrl: { type: String },
    pageTitle: { type: String },
    referrer: { type: String },
    visitCount: { type: Number, default: 1 },
    stayDurationSeconds: { type: Number, default: 0 },
    lastSeenAt: { type: Date },
    rawWebhookPayload: { type: Schema.Types.Mixed },
    stageTrace: [
      {
        _id: false,
        at: { type: Date },
        userMessage: { type: String },
        stage: { type: String },
        serviceTrack: { type: String },
        intent: { type: String },
        topicKnown: { type: Boolean },
        hookUnlocked: { type: Boolean },
        unlockReason: { type: String },
        nextQuestion: { type: String },
        directive: { type: String },
      },
    ],
  },
  { timestamps: true }
);

// Dashboards (/live-stats, /new-live-chat, /chats) sort and window by updatedAt.
ChatLogSchema.index({ updatedAt: -1 });

// Ensure model is re-compiled if schema was modified during next dev session
if (mongoose.models.ChatLog) {
  delete (mongoose.models as any).ChatLog;
}

const ChatLogModel = mongoose.model<IChatLog>('ChatLog', ChatLogSchema);
export default ChatLogModel as mongoose.Model<IChatLog>;

