import mongoose, { Schema, Document } from 'mongoose';

export interface IAppSetting extends Document {
  key: string;
  emmaAutoReplyEnabled?: boolean;
  // Legacy / Fallback
  chatToCallAgentId?: string;
  chatToCallAgentName?: string;
  chatToCallPhoneNumberId?: string;
  chatToCallPhoneNumber?: string;
  // SMM Chat-to-Call Voice Agent
  smmAgentId?: string;
  smmAgentName?: string;
  smmPhoneNumberId?: string;
  smmPhoneNumber?: string;
  // Website Live Chat Voice Agent
  liveChatAgentId?: string;
  liveChatAgentName?: string;
  liveChatPhoneNumberId?: string;
  liveChatPhoneNumber?: string;
  chatDelayEnabled?: boolean;
  chatDelaySeconds?: number;
  // Channel-Specific Chat Response Delays & Model Config
  liveChatModel?: string;
  liveChatDelayEnabled?: boolean;
  liveChatDelaySeconds?: number;
  liveChatTypingSpeedCps?: number;
  liveChatBubbleDelaySeconds?: number;
  smmChatDelayEnabled?: boolean;
  smmChatDelaySeconds?: number;
  emailHumanApprovalRequired?: boolean;
  updatedAt: Date;
  createdAt: Date;
}

const AppSettingSchema: Schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    emmaAutoReplyEnabled: { type: Boolean, default: true },
    chatToCallAgentId: { type: String },
    chatToCallAgentName: { type: String },
    chatToCallPhoneNumberId: { type: String },
    chatToCallPhoneNumber: { type: String },
    smmAgentId: { type: String },
    smmAgentName: { type: String },
    smmPhoneNumberId: { type: String },
    smmPhoneNumber: { type: String },
    liveChatAgentId: { type: String },
    liveChatAgentName: { type: String },
    liveChatPhoneNumberId: { type: String },
    liveChatPhoneNumber: { type: String },
    chatDelayEnabled: { type: Boolean, default: true },
    chatDelaySeconds: { type: Number, default: 30 },
    liveChatModel: { type: String, default: 'gemini-3.5-flash-lite' },
    liveChatDelayEnabled: { type: Boolean, default: true },
    liveChatDelaySeconds: { type: Number, default: 2 },
    liveChatTypingSpeedCps: { type: Number, default: 30 },
    liveChatBubbleDelaySeconds: { type: Number, default: 1.5 },
    smmChatDelayEnabled: { type: Boolean, default: true },
    smmChatDelaySeconds: { type: Number, default: 30 },
    emailHumanApprovalRequired: { type: Boolean, default: true },
  },
  { timestamps: true, strict: false }
);

if (
  mongoose.models.AppSetting &&
  !mongoose.models.AppSetting.schema.path('emailHumanApprovalRequired')
) {
  delete mongoose.models.AppSetting;
}

const AppSettingModel =
  mongoose.models.AppSetting || mongoose.model<IAppSetting>('AppSetting', AppSettingSchema);

export default AppSettingModel as mongoose.Model<IAppSetting>;
