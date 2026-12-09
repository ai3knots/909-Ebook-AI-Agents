import mongoose, { Schema, Document } from 'mongoose';

/**
 * Latest "seen" moment per author, fed by Meta read-receipt webhooks. A separate collection so
 * the busy ChatLog documents are not touched by every read event.
 */
export interface IChatReadReceipt extends Document {
  senderPsid: string;
  platform: 'messenger' | 'instagram';
  /** Messages we sent before this moment have been opened by the author. */
  seenUpTo: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ChatReadReceiptSchema: Schema = new Schema(
  {
    senderPsid: { type: String, required: true },
    platform: { type: String, enum: ['messenger', 'instagram'], required: true },
    seenUpTo: { type: Date, required: true },
  },
  { timestamps: true }
);
ChatReadReceiptSchema.index({ senderPsid: 1, platform: 1 }, { unique: true });

const ChatReadReceiptModel =
  mongoose.models.ChatReadReceipt ||
  mongoose.model<IChatReadReceipt>('ChatReadReceipt', ChatReadReceiptSchema);
export default ChatReadReceiptModel as mongoose.Model<IChatReadReceipt>;
