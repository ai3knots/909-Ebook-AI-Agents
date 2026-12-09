import mongoose, { Schema, Document } from 'mongoose';
import { PAYMENT_METHODS, type PaymentChoice } from '@/lib/paymentMethodsConfig';
import { BRAND_SCHEMA_FIELD } from './shared/brandField';
import type { BrandKey } from '@/lib/brands';

export type LeadStanding = 'open' | 'closed' | 'dead';

export type FollowUpExecutionStatus =
  | 'scheduled'
  | 'dialing'
  | 'completed'
  | 'voicemail'
  | 'busy'
  | 'failed'
  | 'cancelled'
  | 'skipped'
  | 'rescheduled';

export interface IFollowUpHistoryEntry {
  scheduleToken: string;
  scheduledFor?: string;
  delayMinutes?: number;
  requestedTimeText?: string;
  status: FollowUpExecutionStatus;
  triggerSource?: string;
  inngestEventId?: string;
  inngestRunId?: string;
  callLogId?: string;
  conversationId?: string;
  durationSecs?: number;
  callOutcome?: string;
  outcomeSummary?: string;
  errorReason?: string;
  recordingUrl?: string;
  scheduledAt: Date;
  executedAt?: Date;
  completedAt?: Date;
}

export type LeadEmailScenario =
  | 'call_scheduled'
  | 'call_not_scheduled'
  | 'unreachable_phone'
  | 'plans_roadmap'
  | 'general';

export interface ILeadEmailAttachment {
  filename: string;
  contentType?: string;
  size?: number;
  url: string;
}

export interface ILeadEmailDraft {
  status: 'none' | 'pending_approval' | 'sent' | 'dismissed';
  recipientEmail?: string;
  recipientName?: string;
  subject?: string;
  body?: string;
  advisorName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  ccEmail?: string;
  scenario?: LeadEmailScenario;
  callScheduledState?: 'scheduled' | 'not_scheduled';
  scheduledTimeText?: string;
  attachments?: ILeadEmailAttachment[];
  sourceCallLogId?: string;
  sourceConversationId?: string;
  generatedBy?: 'llm_auto' | 'manual_regenerate' | 'post_call_trigger' | 'chat_trigger';
  generatedAt?: Date;
  sentAt?: Date;
  sentBy?: string;
}

export interface ILeadEmailHistoryEntry {
  _id?: mongoose.Types.ObjectId;
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  body: string;
  advisorName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  ccEmail?: string;
  scenario?: LeadEmailScenario;
  callScheduledState?: 'scheduled' | 'not_scheduled';
  scheduledTimeText?: string;
  sentBy?: 'human_approved' | 'alex_auto' | 'manual_general' | 'client_reply';
  messageId?: string;
  sourceCallLogId?: string;
  sourceConversationId?: string;
  attachments?: ILeadEmailAttachment[];
  direction?: 'inbound' | 'outbound';
  sentAt: Date;
}

export interface ILeadBilling {
  shareToken?: string;
  invoiceNumber?: string;
  amount?: number;
  /** Full plan price when `amount` was a part payment. */
  totalAmount?: number;
  plan?: string;
  track?: string;
  email?: string;
  paymentMethod?: PaymentChoice;
  earlierTokens?: string[];
  autoForms?: boolean;
  status?: 'pending' | 'paid' | 'forms_sent';
  resumeRequested?: boolean;
  paidAt?: Date;
  formsSentAt?: Date;
  /** When the project manager was emailed about this paid invoice. */
  pmNotifiedAt?: Date;
  updatedAt?: Date;
}

/** Sales hand-off: the AI caller is done with this lead and a person takes over (see lib/handoff). */
export type LeadHandoffState = 'bot_done' | 'claimed' | 'closed';
export interface ILeadHandoff {
  state: LeadHandoffState;
  reason: string;
  /** Lower = higher in the sales queue (603 first). */
  priority: number;
  unconnectedStreak?: number;
  sip603Streak?: number;
  lastFailure?: string;
  at: Date;
  claimedBy?: string;
  claimedAt?: Date;
  closedAs?: 'dead' | 'handled';
  closedAt?: Date;
}

export interface ILead extends Document {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  email?: string;
  company?: string;
  context?: string;
  bookTopic?: string;
  writingStage?: string;
  batchId?: string;
  batchName?: string;
  source?: string;
  callType: 'manual' | 'auto';
  callDelayMinutes?: number;
  status: string;
  leadStanding?: LeadStanding;
  stayOpenApprovalRequired?: boolean;
  stayOpenApprovalReason?: string;
  stayOpenApprovedAt?: Date;
  callStatus: string;
  elevenlabsConversationId?: string;
  callSummary?: string;
  recordingUrl?: string;
  callErrorReason?: string;
  preferredCallbackTime?: string;
  preferredTimezone?: string;
  followUpStatus?: string;
  lastCallOutcome?: string;
  lastCallSummary?: string;
  lastConversationId?: string;
  lastCompletedStage?: string;
  followUpNotes?: string;
  senderPsid?: string;
  profilePic?: string;
  socialUsername?: string;
  leadSource?: string;
  /** Brand (website) the lead came from. Missing on legacy docs = default brand (mps in this project). */
  brand?: BrandKey;
  handoff?: ILeadHandoff;
  ppcOrigin?: 'human_ppc' | 'bot_ppc' | 'unknown';
  widgetModeAtCapture?: 'ai' | 'human';
  recoveryCallAt?: Date;
  activeScheduleToken?: string;
  billing?: ILeadBilling;
  lastCalledAt?: Date;
  callAttempts?: number;
  followUpHistory?: IFollowUpHistoryEntry[];
  humanNotes?: Array<{
    _id?: mongoose.Types.ObjectId;
    content: string;
    authorName?: string;
    createdAt: Date;
  }>;
  agentNotes?: Array<{
    _id?: mongoose.Types.ObjectId;
    content: string;
    authorName?: string;
    createdAt: Date;
  }>;
  lastEmailSentAt?: Date;
  lastEmailSubject?: string;
  lastEmailScenario?: string;
  emailDraft?: ILeadEmailDraft;
  emailHistory?: ILeadEmailHistoryEntry[];
  signupMetadata?: {
    fullName?: string;
    message?: string;
    consentAccepted?: boolean;
    consentAcceptedAt?: Date;
    formName?: string;
    pageUrl?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

const LeadSchema: Schema = new Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, default: '' },
    phoneNumber: { type: String, required: true },
    email: { type: String },
    company: { type: String },
    context: { type: String },
    bookTopic: { type: String },
    writingStage: { type: String },
    batchId: { type: String },
    batchName: { type: String },
    source: { type: String, default: 'manual' },
    callType: { type: String, enum: ['manual', 'auto'], default: 'manual' },
    callDelayMinutes: { type: Number },
    status: { type: String, default: 'new' },
    leadStanding: {
      type: String,
      enum: ['open', 'closed', 'dead'],
      default: 'open',
      index: true,
    },
    stayOpenApprovalRequired: { type: Boolean, default: false, index: true },
    stayOpenApprovalReason: { type: String },
    stayOpenApprovedAt: { type: Date },
    callStatus: { type: String, default: 'pending' },
    elevenlabsConversationId: { type: String },
    callSummary: { type: String },
    recordingUrl: { type: String },
    callErrorReason: { type: String },
    preferredCallbackTime: { type: String },
    preferredTimezone: { type: String },
    followUpStatus: { type: String, default: 'none' },
    lastCallOutcome: { type: String, default: 'no_interaction' },
    lastCallSummary: { type: String },
    lastConversationId: { type: String },
    lastCompletedStage: { type: String, default: 'no_interaction' },
    followUpNotes: { type: String },
    senderPsid: { type: String, index: true },
    profilePic: { type: String },
    socialUsername: { type: String },
    leadSource: { type: String },
    brand: BRAND_SCHEMA_FIELD,
    handoff: {
      state: { type: String, enum: ['bot_done', 'claimed', 'closed'], index: true },
      reason: { type: String },
      priority: { type: Number },
      unconnectedStreak: { type: Number },
      sip603Streak: { type: Number },
      lastFailure: { type: String },
      at: { type: Date },
      claimedBy: { type: String },
      claimedAt: { type: Date },
      closedAs: { type: String, enum: ['dead', 'handled'] },
      closedAt: { type: Date },
    },
    ppcOrigin: { type: String, enum: ['human_ppc', 'bot_ppc', 'unknown'], index: true },
    widgetModeAtCapture: { type: String, enum: ['ai', 'human'] },
    recoveryCallAt: { type: Date },
    activeScheduleToken: { type: String },
    billing: {
      shareToken: { type: String },
      invoiceNumber: { type: String },
      amount: { type: Number },
      totalAmount: { type: Number },
      plan: { type: String },
      track: { type: String },
      email: { type: String },
      paymentMethod: { type: String, enum: [...PAYMENT_METHODS] },
      /** Links sent earlier in the same billing (method changed): they stay payable, so they are watched too. */
      earlierTokens: { type: [String], default: undefined },
      /** Set on invoices whose forms may be sent automatically once a later payment is detected. */
      autoForms: { type: Boolean },
      status: { type: String, enum: ['pending', 'paid', 'forms_sent'] },
      resumeRequested: { type: Boolean, default: false },
      paidAt: { type: Date },
      formsSentAt: { type: Date },
      pmNotifiedAt: { type: Date },
      updatedAt: { type: Date },
    },
    lastCalledAt: { type: Date },
    callAttempts: { type: Number, default: 0 },
    humanNotes: [
      {
        content: { type: String, required: true, trim: true },
        authorName: { type: String, default: 'Consultant' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    agentNotes: [
      {
        content: { type: String, required: true, trim: true },
        authorName: { type: String, default: 'Consultant' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    followUpHistory: [
      {
        scheduleToken: { type: String, required: true },
        scheduledFor: { type: String },
        delayMinutes: { type: Number },
        requestedTimeText: { type: String },
        status: {
          type: String,
          enum: [
            'scheduled',
            'dialing',
            'completed',
            'voicemail',
            'busy',
            'failed',
            'cancelled',
            'skipped',
            'rescheduled',
          ],
          default: 'scheduled',
        },
        triggerSource: { type: String },
        inngestEventId: { type: String },
        inngestRunId: { type: String },
        callLogId: { type: String },
        conversationId: { type: String },
        durationSecs: { type: Number },
        callOutcome: { type: String },
        outcomeSummary: { type: String },
        errorReason: { type: String },
        recordingUrl: { type: String },
        scheduledAt: { type: Date, default: Date.now },
        executedAt: { type: Date },
        completedAt: { type: Date },
      },
    ],
    lastEmailSentAt: { type: Date },
    lastEmailSubject: { type: String },
    lastEmailScenario: { type: String },
    emailDraft: {
      status: {
        type: String,
        enum: ['none', 'pending_approval', 'sent', 'dismissed'],
        default: 'none',
      },
      recipientEmail: { type: String },
      recipientName: { type: String },
      subject: { type: String },
      body: { type: String },
      advisorName: { type: String },
      advisorPhone: { type: String },
      advisorEmail: { type: String },
      ccEmail: { type: String },
      scenario: {
        type: String,
        enum: ['call_scheduled', 'call_not_scheduled', 'unreachable_phone', 'plans_roadmap', 'general'],
      },
      callScheduledState: {
        type: String,
        enum: ['scheduled', 'not_scheduled'],
      },
      scheduledTimeText: { type: String },
      attachments: [
        {
          filename: { type: String },
          contentType: { type: String },
          size: { type: Number },
          url: { type: String },
        },
      ],
      generatedBy: { type: String },
      generatedAt: { type: Date },
      sentAt: { type: Date },
      sentBy: { type: String },
      sourceCallLogId: { type: String },
      sourceConversationId: { type: String },
    },
    emailHistory: [
      {
        recipientEmail: { type: String, required: true },
        recipientName: { type: String },
        subject: { type: String, required: true },
        body: { type: String, required: true },
        advisorName: { type: String },
        advisorPhone: { type: String },
        advisorEmail: { type: String },
        ccEmail: { type: String },
        scenario: { type: String },
        callScheduledState: {
          type: String,
          enum: ['scheduled', 'not_scheduled'],
        },
        scheduledTimeText: { type: String },
        sentBy: { type: String },
        messageId: { type: String },
        sourceCallLogId: { type: String },
        sourceConversationId: { type: String },
        attachments: [
          {
            filename: { type: String },
            contentType: { type: String },
            size: { type: Number },
            url: { type: String },
          },
        ],
        direction: { type: String },
        sentAt: { type: Date, default: Date.now },
      },
    ],
    signupMetadata: {
      fullName: { type: String },
      message: { type: String },
      consentAccepted: { type: Boolean, default: false },
      consentAcceptedAt: { type: Date },
      formName: { type: String },
      pageUrl: { type: String },
    },
  },
  { timestamps: true }
);

if (
  mongoose.models.Lead &&
  (!mongoose.models.Lead.schema.path('humanNotes') ||
    !mongoose.models.Lead.schema.path('agentNotes') ||
    !mongoose.models.Lead.schema.path('preferredTimezone') ||
    !mongoose.models.Lead.schema.path('followUpHistory') ||
    !mongoose.models.Lead.schema.path('emailHistory') ||
    !mongoose.models.Lead.schema.path('emailDraft') ||
    !mongoose.models.Lead.schema.path('emailDraft.sourceCallLogId') ||
    !mongoose.models.Lead.schema.path('billing.status') ||
    !mongoose.models.Lead.schema.path('billing.paymentMethod') ||
    !mongoose.models.Lead.schema.path('billing.autoForms') ||
    !mongoose.models.Lead.schema.path('billing.totalAmount') ||
    !mongoose.models.Lead.schema.path('billing.pmNotifiedAt') ||
    !mongoose.models.Lead.schema.path('signupMetadata') ||
    !mongoose.models.Lead.schema.path('ppcOrigin') ||
    !mongoose.models.Lead.schema.path('brand') ||
    !mongoose.models.Lead.schema.path('handoff.state'))
) {
  delete mongoose.models.Lead;
}

const LeadModel = mongoose.models.Lead || mongoose.model<ILead>('Lead', LeadSchema);
export default LeadModel as mongoose.Model<ILead>;
