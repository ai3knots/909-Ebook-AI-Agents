import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';
import { formatDisplayPhoneNumber } from '@/lib/leadValidator';
import { deriveAdvisorNameFromAgentName } from '@/lib/leadContextBuilder';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { getCcEmail } from '@/lib/emailConfig';

export const CONSTANT_ADVISOR_NAME = process.env.ADVISOR_NAME?.trim() || 'Alex';
export const CONSTANT_ADVISOR_TITLE =
  process.env.ADVISOR_TITLE?.trim() || 'Senior Publishing Consultant';
export const CONSTANT_ADVISOR_PHONE =
  process.env.ADVISOR_PHONE?.trim() ||
  process.env.AGENT_PHONE_NUMBER?.trim() ||
  '';
export const CONSTANT_ADVISOR_EMAIL =
  process.env.Email?.trim() ||
  process.env.SMTP_USER?.trim() ||
  '';

/**
 * Resolves active consultant sender & direct email strictly from .env (`Email` or `SMTP_USER`).
 */
export function getAdvisorEmail(): string {
  return (
    process.env.Email?.trim() ||
    process.env.SMTP_USER?.trim() ||
    CONSTANT_ADVISOR_EMAIL
  );
}

/**
 * Returns true when an advisor phone is blank or whitespace.
 */
export function isLegacyAdvisorPhone(phone?: string): boolean {
  return Boolean(!phone || !phone.trim());
}

/**
 * Resolves advisor name, phone number, direct email, and CC email from MongoDB AppSetting first
 * (`new_live_chat_runtime_config` / `chat_to_call_config`), falling back to `.env`.
 */
export async function resolveAdvisorContactConfig(
  channel: 'live' | 'smm' = 'live'
): Promise<{
  advisorName: string;
  advisorPhone: string;
  advisorEmail: string;
  ccEmail: string;
}> {
  const envAdvisorEmail = getAdvisorEmail();
  const envCcEmail = getCcEmail();

  try {
    await connectDB();
    const [creds, runtimeDoc, callConfigDoc] = await Promise.all([
      getActiveChatToCallCredentials(channel),
      AppSettingModel.findOne({ key: 'new_live_chat_runtime_config' }).lean() as Promise<any>,
      AppSettingModel.findOne({ key: 'chat_to_call_config' }).lean() as Promise<any>,
    ]);

    const dbAdvisorEmail = (
      runtimeDoc?.liveChatAdvisorEmail ||
      callConfigDoc?.advisorEmail ||
      ''
    ).trim();
    const dbCcEmail = (
      runtimeDoc?.liveChatCcEmail ||
      callConfigDoc?.ccEmail ||
      ''
    ).trim();

    const advisorEmail = dbAdvisorEmail || envAdvisorEmail;
    const ccEmail = dbCcEmail || envCcEmail;

    // Auto-persist active emails into MongoDB if missing so DB acts as primary source of truth
    const runtimeBackfill: Record<string, any> = {};
    if ((!runtimeDoc || !runtimeDoc.liveChatAdvisorEmail) && advisorEmail) {
      runtimeBackfill.liveChatAdvisorEmail = advisorEmail;
    }
    if ((!runtimeDoc || !runtimeDoc.liveChatCcEmail) && ccEmail) {
      runtimeBackfill.liveChatCcEmail = ccEmail;
    }
    if (Object.keys(runtimeBackfill).length > 0) {
      await AppSettingModel.findOneAndUpdate(
        { key: 'new_live_chat_runtime_config' },
        {
          $set: { ...runtimeBackfill, updatedAt: new Date() },
          $setOnInsert: { key: 'new_live_chat_runtime_config', createdAt: new Date() },
        },
        { upsert: true }
      ).catch(() => null);
    }

    const rawPhone =
      creds?.phoneNumber ||
      runtimeDoc?.liveChatOutboundPhoneNumber ||
      process.env.ADVISOR_PHONE?.trim() ||
      process.env.AGENT_PHONE_NUMBER?.trim() ||
      '';

    const advisorPhone = formatDisplayPhoneNumber(rawPhone);
    const advisorName =
      (channel === 'live' ? runtimeDoc?.liveChatAdvisorName || '' : '').trim() ||
      deriveAdvisorNameFromAgentName(creds?.agentName) ||
      CONSTANT_ADVISOR_NAME;

    return { advisorName, advisorPhone, advisorEmail, ccEmail };
  } catch (err) {
    console.warn('⚠️ [AdvisorContactConfig] Fallback to env defaults:', err);
    return {
      advisorName: CONSTANT_ADVISOR_NAME,
      advisorPhone: formatDisplayPhoneNumber(
        process.env.ADVISOR_PHONE?.trim() ||
          process.env.AGENT_PHONE_NUMBER?.trim() ||
          CONSTANT_ADVISOR_PHONE
      ),
      advisorEmail: envAdvisorEmail,
      ccEmail: envCcEmail,
    };
  }
}

/**
 * Returns whether human approval is required in CRM before Alex sends emails.
 * Defaults to true when unset or until switched OFF in CRM.
 */
export async function getEmailHumanApprovalRequired(): Promise<boolean> {
  try {
    await connectDB();
    const setting = await AppSettingModel.findOne({ key: 'global_settings' }).lean();
    if (setting && setting.emailHumanApprovalRequired === false) {
      return false;
    }
    return true;
  } catch (err) {
    console.warn('⚠️ [EmailApprovalSetting] Failed to read setting, defaulting to true:', err);
    return true;
  }
}

/**
 * Updates the CRM human approval toggle for outgoing context emails.
 */
export async function setEmailHumanApprovalRequired(required: boolean): Promise<boolean> {
  await connectDB();
  const updated = await AppSettingModel.findOneAndUpdate(
    { key: 'global_settings' },
    { $set: { emailHumanApprovalRequired: required } },
    { upsert: true, returnDocument: 'after' }
  ).lean();
  return updated?.emailHumanApprovalRequired !== false;
}
