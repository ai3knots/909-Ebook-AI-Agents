import mongoose, { Schema, Document } from 'mongoose';

export type FollowUpStatus = 'pending' | 'claimed' | 'cancelled' | 'failed' | 'completed';

export interface IFollowUpStep {
  text?: string;
  generatedAt?: Date;
  sentAt?: Date;
  /** True when the text was generated in dry-run mode and never sent. */
  dryRun?: boolean;
  metaMessageId?: string;
  model?: string;
  /** The AI's original wording when a human edited the text before sending. */
  originalText?: string;
  /** Email of the admin who approved and sent this step. */
  sentBy?: string;
  /** Why a reviewer should look twice (author seemed to decline, AI doubted it was welcome). */
  caution?: string;
  /** How many times a reviewer asked for a fresh draft. */
  regenerations?: number;
}

export interface IFollowUp extends Document {
  chatLogId: mongoose.Types.ObjectId;
  senderPsid: string;
  platform: 'messenger' | 'instagram';
  /** Number of follow-ups actually sent in this cycle (0, 1 or 2). */
  step: number;
  status: FollowUpStatus;
  stopReason?: string;
  optedOut: boolean;
  cycleStartedAt?: Date;
  /** Set while a sweep is processing this chat; used to detect stale claims. */
  claimedAt?: Date;
  attempts: number;
  lastError?: string;
  lastDecision?: { reason: string; at: Date };
  first?: IFollowUpStep;
  second?: IFollowUpStep;
  createdAt: Date;
  updatedAt: Date;
}

const StepSchema = new Schema(
  {
    text: { type: String },
    generatedAt: { type: Date },
    sentAt: { type: Date },
    dryRun: { type: Boolean },
    metaMessageId: { type: String },
    model: { type: String },
    originalText: { type: String },
    sentBy: { type: String },
    caution: { type: String },
    regenerations: { type: Number },
  },
  { _id: false }
);

const FollowUpSchema: Schema = new Schema(
  {
    chatLogId: { type: Schema.Types.ObjectId, ref: 'ChatLog', required: true, unique: true },
    senderPsid: { type: String, required: true, index: true },
    platform: { type: String, enum: ['messenger', 'instagram'], required: true },
    step: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['pending', 'claimed', 'cancelled', 'failed', 'completed'],
      default: 'pending',
    },
    stopReason: { type: String },
    optedOut: { type: Boolean, default: false },
    cycleStartedAt: { type: Date },
    claimedAt: { type: Date },
    attempts: { type: Number, default: 0 },
    lastError: { type: String },
    lastDecision: {
      type: new Schema({ reason: String, at: Date }, { _id: false }),
    },
    first: { type: StepSchema },
    second: { type: StepSchema },
  },
  { timestamps: true }
);

const FollowUpModel =
  mongoose.models.FollowUp || mongoose.model<IFollowUp>('FollowUp', FollowUpSchema);
export default FollowUpModel as mongoose.Model<IFollowUp>;
