import mongoose, { Schema, Document } from 'mongoose';

export interface ICallLog extends Document {
  leadId: mongoose.Types.ObjectId;
  batchId?: string;
  callStatus: string;
  callDurationSecs?: number;
  elevenlabsConversationId?: string;
  callSummary?: string;
  recordingUrl?: string;
  callErrorReason?: string;
  sipCode?: number;
  dialDurationMs?: number;
  failureCategory?: string;
  failureVerdict?: string;
  recommendedAction?: string;
  callOutcome?: string;
  lastCompletedStage?: string;
  followUpRequired?: boolean;
  preferredCallbackTime?: string;
  bookTopic?: string;
  writingStage?: string;
  servicesDiscussed?: string;
  followUpContext?: string;
  confirmedEmail?: string;
  confirmedPhone?: string;
  sessionId?: string;
  ip?: string;
  scheduleToken?: string;
  scheduledFor?: string;
  triggerSource?: string;
  contextEmailStatus?: 'none' | 'drafted' | 'sent';
  contextEmailProcessedAt?: Date;
  autoRetryScheduled?: boolean;
  autoRetryToken?: string;
  autoRetryScheduledFor?: string;
  callAnalysis?: any;
  rawWebhookPayload?: any;
  createdAt: Date;
  updatedAt: Date;
}

const CallLogSchema: Schema = new Schema(
  {
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', required: true },
    sessionId: { type: String, index: true },
    ip: { type: String, index: true },
    scheduleToken: { type: String, index: true },
    scheduledFor: { type: String },
    triggerSource: { type: String },
    contextEmailStatus: {
      type: String,
      enum: ['none', 'drafted', 'sent'],
      default: 'none',
    },
    contextEmailProcessedAt: { type: Date },
    autoRetryScheduled: { type: Boolean, default: false },
    autoRetryToken: { type: String },
    autoRetryScheduledFor: { type: String },
    batchId: { type: String },
    callStatus: { type: String, required: true },
    callDurationSecs: { type: Number, default: 0 },
    elevenlabsConversationId: { type: String },
    callSummary: { type: String },
    recordingUrl: { type: String },
    callErrorReason: { type: String },
    sipCode: { type: Number },
    dialDurationMs: { type: Number },
    failureCategory: { type: String },
    failureVerdict: { type: String },
    recommendedAction: { type: String },
    callOutcome: { type: String },
    lastCompletedStage: { type: String },
    followUpRequired: { type: Boolean, default: false },
    preferredCallbackTime: { type: String },
    bookTopic: { type: String },
    writingStage: { type: String },
    servicesDiscussed: { type: String },
    followUpContext: { type: String },
    confirmedEmail: { type: String },
    confirmedPhone: { type: String },
    callAnalysis: { type: Schema.Types.Mixed },
    rawWebhookPayload: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

if (
  mongoose.models.CallLog &&
  (!mongoose.models.CallLog.schema.path('contextEmailStatus') ||
    !mongoose.models.CallLog.schema.path('autoRetryScheduled') ||
    !mongoose.models.CallLog.schema.path('failureCategory'))
) {
  delete mongoose.models.CallLog;
}

const CallLogModel = mongoose.models.CallLog || mongoose.model<ICallLog>('CallLog', CallLogSchema);
export default CallLogModel as mongoose.Model<ICallLog>;
