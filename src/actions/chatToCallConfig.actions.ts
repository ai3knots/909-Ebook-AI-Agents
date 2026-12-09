"use server";

import connectDB from "@/lib/mongodb";
import AppSettingModel from "@/models/AppSetting";
import { getAgents, getPhoneNumbers } from "@/lib/elevenlabs";
import { revalidatePath } from "next/cache";
import { fail, getErrorMessage } from "@/lib/shared";
import { LIVE_CHAT_ADVISOR, resolveLiveChatVoiceAgentName } from "@/lib/liveChatAdvisorConfig";

const CHAT_TO_CALL_CONFIG_KEY = "chat_to_call_config";
const DEFAULT_SMM_AGENT_ID = "agent_5901m5f318jgfncbqfybkbcyqf16";
const DEFAULT_LIVE_AGENT_ID = LIVE_CHAT_ADVISOR.defaultVoiceAgentId;
const DEFAULT_PHONE_NUMBER_ID = process.env.CHAT_TO_CALL_PHONE_NUMBER_ID || process.env.AGENT_PHONE_NUMBER_ID || LIVE_CHAT_ADVISOR.defaultOutboundPhoneId;

export interface ChatToCallConfigResponse {
  success: boolean;
  channel: 'smm' | 'live';
  agentId: string;
  agentName: string;
  phoneNumberId: string;
  phoneNumber: string;
  agents: Array<{ agent_id: string; name: string }>;
  phoneNumbers: Array<{ phone_number_id: string; phone_number: string; label?: string; provider?: string }>;
  error?: string;
}

/**
 * Fast helper used across server actions, tools, and background workers
 * to fetch the currently active Voice Agent and Phone Number credentials
 * for either SMM Social Chat or Website Live Chat.
 */
export async function getActiveChatToCallCredentials(channel: 'smm' | 'live' = 'smm'): Promise<{
  agentId: string;
  agentPhoneNumberId: string;
  agentName: string;
  phoneNumber: string;
}> {
  try {
    await connectDB();
    const setting = await AppSettingModel.findOne({ key: CHAT_TO_CALL_CONFIG_KEY }).lean();

    if (channel === 'live') {
      const runtimeDoc = (await AppSettingModel.findOne({ key: 'new_live_chat_runtime_config' }).lean()) as any;
      const agentId = setting?.liveChatAgentId || runtimeDoc?.liveChatVoiceAgentId || DEFAULT_LIVE_AGENT_ID;
      const agentPhoneNumberId = setting?.liveChatPhoneNumberId || runtimeDoc?.liveChatOutboundPhoneNumberId || DEFAULT_PHONE_NUMBER_ID;
      const agentName = resolveLiveChatVoiceAgentName(setting?.liveChatAgentName || runtimeDoc?.liveChatVoiceAgentName);
      const phoneNumber = setting?.liveChatPhoneNumber || runtimeDoc?.liveChatOutboundPhoneNumber || LIVE_CHAT_ADVISOR.defaultOutboundPhone;

      return {
        agentId,
        agentPhoneNumberId,
        agentName,
        phoneNumber,
      };
    }

    // Default: SMM Social Chat
    const agentId = setting?.smmAgentId || setting?.chatToCallAgentId || DEFAULT_SMM_AGENT_ID;
    const agentPhoneNumberId = setting?.smmPhoneNumberId || setting?.chatToCallPhoneNumberId || DEFAULT_PHONE_NUMBER_ID;
    const agentName = setting?.smmAgentName || setting?.chatToCallAgentName || "Emma - American";
    const phoneNumber = setting?.smmPhoneNumber || setting?.chatToCallPhoneNumber || "+1 972 961 2852";

    return {
      agentId,
      agentPhoneNumberId,
      agentName,
      phoneNumber,
    };
  } catch (error) {
    console.error("Error reading active Chat-to-Call credentials from MongoDB:", error);
    const isLive = channel === 'live';
    return {
      agentId: isLive ? DEFAULT_LIVE_AGENT_ID : DEFAULT_SMM_AGENT_ID,
      agentPhoneNumberId: DEFAULT_PHONE_NUMBER_ID,
      agentName: isLive ? LIVE_CHAT_ADVISOR.defaultVoiceAgentName : "Emma - American",
      phoneNumber: isLive ? LIVE_CHAT_ADVISOR.defaultOutboundPhone : "+1 972 961 2852",
    };
  }
}

/**
 * Fetches the active voice configuration for the requested channel ('smm' or 'live')
 * along with all available ElevenLabs agents and phone numbers.
 */
export async function getChatToCallConfig(channel: 'smm' | 'live' = 'smm'): Promise<ChatToCallConfigResponse> {
  try {
    await connectDB();

    const [setting, agentsData, phoneNumbersData] = await Promise.all([
      AppSettingModel.findOne({ key: CHAT_TO_CALL_CONFIG_KEY }).lean(),
      getAgents(),
      getPhoneNumbers(),
    ]);

    const rawAgents = agentsData?.agents || agentsData || [];
    const rawPhones = Array.isArray(phoneNumbersData) ? phoneNumbersData : [];

    const agentsList = rawAgents.map((a: any) => ({
      agent_id: a.agent_id || a.id,
      name: a.name || "Unnamed Agent",
    }));

    const phonesList = rawPhones.map((p: any) => ({
      phone_number_id: p.phone_number_id || p.id,
      phone_number: p.phone_number || p.number || "Unknown Phone",
      label: p.label || p.provider,
      provider: p.provider,
    }));

    const isLive = channel === 'live';
    const fallbackAgent = "agent_5901m5f318jgfncbqfybkbcyqf16";

    const activeAgentId = isLive
      ? (setting?.liveChatAgentId || fallbackAgent)
      : (setting?.smmAgentId || setting?.chatToCallAgentId || fallbackAgent);

    const activePhoneId = isLive
      ? (setting?.liveChatPhoneNumberId || DEFAULT_PHONE_NUMBER_ID)
      : (setting?.smmPhoneNumberId || setting?.chatToCallPhoneNumberId || DEFAULT_PHONE_NUMBER_ID);

    // Match human readable names
    const matchedAgent = agentsList.find((a: any) => a.agent_id === activeAgentId);
    const matchedPhone = phonesList.find((p: any) => p.phone_number_id === activePhoneId);

    const activeAgentName = matchedAgent?.name || (isLive
      ? resolveLiveChatVoiceAgentName(setting?.liveChatAgentName)
      : (setting?.smmAgentName || setting?.chatToCallAgentName || "Emma - American"));

    const activePhoneNumber = matchedPhone?.phone_number || (isLive
      ? (setting?.liveChatPhoneNumber || LIVE_CHAT_ADVISOR.defaultOutboundPhone)
      : (setting?.smmPhoneNumber || setting?.chatToCallPhoneNumber || "+1 972 961 2852"));

    return {
      success: true,
      channel,
      agentId: activeAgentId,
      agentName: activeAgentName,
      phoneNumberId: activePhoneId,
      phoneNumber: activePhoneNumber,
      agents: agentsList,
      phoneNumbers: phonesList,
    };
  } catch (error: unknown) {
    console.error("Error fetching Chat-to-Call config:", error);
    const isLive = channel === 'live';
    return {
      success: false,
      channel,
      agentId: isLive ? DEFAULT_LIVE_AGENT_ID : DEFAULT_SMM_AGENT_ID,
      agentName: isLive ? LIVE_CHAT_ADVISOR.defaultVoiceAgentName : "Emma - American",
      phoneNumberId: DEFAULT_PHONE_NUMBER_ID,
      phoneNumber: isLive ? LIVE_CHAT_ADVISOR.defaultOutboundPhone : "+1 972 961 2852",
      agents: [],
      phoneNumbers: [],
      error: getErrorMessage(error, "Failed to fetch Chat-to-Call config"),
    };
  }
}

/**
 * Saves the selected ElevenLabs Agent ID and Caller ID Phone Number into MongoDB
 * for the specified channel ('smm' | 'live').
 */
export async function saveChatToCallConfig({
  channel = 'smm',
  agentId,
  phoneNumberId,
  agentName,
  phoneNumber,
}: {
  channel?: 'smm' | 'live';
  agentId: string;
  phoneNumberId: string;
  agentName?: string;
  phoneNumber?: string;
}) {
  try {
    if (!agentId || !phoneNumberId) {
      return { success: false, error: "Both Agent ID and Phone Number ID are required." };
    }

    await connectDB();

    const isLive = channel === 'live';
    const updateFields: any = {
      key: CHAT_TO_CALL_CONFIG_KEY,
    };

    if (isLive) {
      updateFields.liveChatAgentId = agentId;
      updateFields.liveChatPhoneNumberId = phoneNumberId;
      if (agentName) updateFields.liveChatAgentName = agentName;
      if (phoneNumber) updateFields.liveChatPhoneNumber = phoneNumber;
    } else {
      updateFields.smmAgentId = agentId;
      updateFields.smmPhoneNumberId = phoneNumberId;
      updateFields.chatToCallAgentId = agentId;
      updateFields.chatToCallPhoneNumberId = phoneNumberId;
      if (agentName) {
        updateFields.smmAgentName = agentName;
        updateFields.chatToCallAgentName = agentName;
      }
      if (phoneNumber) {
        updateFields.smmPhoneNumber = phoneNumber;
        updateFields.chatToCallPhoneNumber = phoneNumber;
      }
    }

    const updated = await AppSettingModel.findOneAndUpdate(
      { key: CHAT_TO_CALL_CONFIG_KEY },
      { $set: updateFields },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    revalidatePath("/chat-to-call");
    revalidatePath("/agent/settings");

    return {
      success: true,
      channel,
      data: {
        agentId: isLive ? updated.liveChatAgentId : updated.smmAgentId,
        agentName: isLive ? updated.liveChatAgentName : updated.smmAgentName,
        phoneNumberId: isLive ? updated.liveChatPhoneNumberId : updated.smmPhoneNumberId,
        phoneNumber: isLive ? updated.liveChatPhoneNumber : updated.smmPhoneNumber,
      },
    };
  } catch (error: unknown) {
    console.error("Error saving Chat-to-Call config:", error);
    return fail(error, "Failed to save Chat-to-Call config");
  }
}
