import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';
import { getAgents, getPhoneNumbers } from '@/lib/elevenlabs';
import { deriveAdvisorNameFromAgentName } from '@/lib/leadContextBuilder';
import { CHAT_DELAY_CONFIG_KEY } from '@/lib/chatConfig';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  LiveChatSequenceConfig,
  normalizeLiveChatSequenceConfig,
} from '@/lib/liveChatSequenceConfig';
import {
  LIVE_CHAT_ADVISOR,
  LiveChatAdvisorPersona,
  resolveLiveChatAdvisorName,
  resolveLiveChatVoiceAgentName,
} from '@/lib/liveChatAdvisorConfig';
import { fail } from '@/lib/shared';

export interface NewLiveChatRuntimeConfig {
  model: string;
  delayEnabled: boolean;
  delaySeconds: number;
  typingSpeedCps: number;
  bubbleDelaySeconds: number;
  preTypingDelaySeconds?: number;
  inactivitySeconds?: number;
  sequenceConfig?: LiveChatSequenceConfig;
  advisorPersona?: LiveChatAdvisorPersona;
  advisorName?: string;
  advisorEmail?: string;
  ccEmail?: string;
  voiceAgentId?: string;
  voiceAgentName?: string;
  outboundPhoneNumberId?: string;
  outboundPhoneNumber?: string;
  availableAgents?: Array<{ agent_id: string; name: string }>;
  availablePhoneNumbers?: Array<{ phone_number_id: string; phone_number: string; label?: string; provider?: string }>;
}

export const NEW_LIVE_CHAT_CONFIG_KEY = 'new_live_chat_runtime_config';
const DEFAULT_LIVE_CHAT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_LIVE_CHAT_DELAY_ENABLED = true;
const DEFAULT_LIVE_CHAT_DELAY_SECONDS = 20;
const DEFAULT_TYPING_SPEED_CPS = 30;
const DEFAULT_BUBBLE_DELAY_SECONDS = 1.5;
const DEFAULT_PRE_TYPING_DELAY_SECONDS = 1.5;
const DEFAULT_INACTIVITY_SECONDS = 120;
const DEFAULT_VOICE_AGENT_ID = LIVE_CHAT_ADVISOR.defaultVoiceAgentId;
const DEFAULT_OUTBOUND_PHONE_ID = LIVE_CHAT_ADVISOR.defaultOutboundPhoneId;

declare global {
  // eslint-disable-next-line no-var
  var __newLiveChatRuntimeCache: { config: NewLiveChatRuntimeConfig; fetchedAt: number } | undefined;
  // eslint-disable-next-line no-var
  var __newLiveChatRuntimeInFlight: Promise<NewLiveChatRuntimeConfig> | undefined;
}

function buildFallbackRuntimeConfig(): NewLiveChatRuntimeConfig {
  return {
    model: DEFAULT_LIVE_CHAT_MODEL,
    delayEnabled: DEFAULT_LIVE_CHAT_DELAY_ENABLED,
    delaySeconds: DEFAULT_LIVE_CHAT_DELAY_SECONDS,
    typingSpeedCps: DEFAULT_TYPING_SPEED_CPS,
    bubbleDelaySeconds: DEFAULT_BUBBLE_DELAY_SECONDS,
    preTypingDelaySeconds: DEFAULT_PRE_TYPING_DELAY_SECONDS,
    inactivitySeconds: DEFAULT_INACTIVITY_SECONDS,
    sequenceConfig: DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
    advisorPersona: LIVE_CHAT_ADVISOR.persona,
    advisorName: LIVE_CHAT_ADVISOR.name,
    advisorEmail: (process.env.Email || process.env.SMTP_USER || '').trim(),
    ccEmail: (process.env.CC_EMAIL || '').trim(),
    voiceAgentId: DEFAULT_VOICE_AGENT_ID,
    voiceAgentName: LIVE_CHAT_ADVISOR.defaultVoiceAgentName,
    outboundPhoneNumberId: DEFAULT_OUTBOUND_PHONE_ID,
    outboundPhoneNumber: LIVE_CHAT_ADVISOR.defaultOutboundPhone,
    availableAgents: [],
    availablePhoneNumbers: [],
  };
}

export async function getLiveChatRuntimeConfig(): Promise<NewLiveChatRuntimeConfig> {
  const cached = globalThis.__newLiveChatRuntimeCache;
  if (cached && Date.now() - cached.fetchedAt < 15000) return cached.config;
  if (globalThis.__newLiveChatRuntimeInFlight) return globalThis.__newLiveChatRuntimeInFlight;

  const fetchPromise = (async (): Promise<NewLiveChatRuntimeConfig> => {
    try {
      await connectDB();
      const [doc, callSetting, agentsData, phonesData] = await Promise.all([
        AppSettingModel.findOne({ key: NEW_LIVE_CHAT_CONFIG_KEY }).lean() as any,
        AppSettingModel.findOne({ key: 'chat_to_call_config' }).lean() as any,
        getAgents().catch(() => ({ agents: [] })),
        getPhoneNumbers().catch(() => []),
      ]);

      const rawAgents = (agentsData as any)?.agents || agentsData || [];
      const rawPhones = Array.isArray(phonesData) ? phonesData : [];
      const availableAgents = rawAgents.map((a: any) => ({
        agent_id: a.agent_id || a.id,
        name: a.name || 'Unnamed Agent',
      }));
      const availablePhoneNumbers = rawPhones.map((p: any) => ({
        phone_number_id: p.phone_number_id || p.id,
        phone_number: p.phone_number || p.number || 'Unknown Phone',
        label: p.label || p.provider,
        provider: p.provider,
      }));

      const activeVoiceAgentId =
        doc?.liveChatVoiceAgentId || callSetting?.liveChatAgentId || DEFAULT_VOICE_AGENT_ID;
      const activePhoneId =
        doc?.liveChatOutboundPhoneNumberId || callSetting?.liveChatPhoneNumberId || DEFAULT_OUTBOUND_PHONE_ID;

      const matchedAgent = availableAgents.find((a: any) => a.agent_id === activeVoiceAgentId);
      const matchedPhone = availablePhoneNumbers.find((p: any) => p.phone_number_id === activePhoneId);

      const voiceAgentName = resolveLiveChatVoiceAgentName(
        matchedAgent?.name || doc?.liveChatVoiceAgentName || callSetting?.liveChatAgentName
      );
      const outboundPhoneNumber =
        matchedPhone?.phone_number ||
        doc?.liveChatOutboundPhoneNumber ||
        callSetting?.liveChatPhoneNumber ||
        LIVE_CHAT_ADVISOR.defaultOutboundPhone;

      const derivedAgentAdvisor = deriveAdvisorNameFromAgentName(voiceAgentName);
      const resolvedAdvisorName = resolveLiveChatAdvisorName(
        derivedAgentAdvisor ||
          (typeof doc?.liveChatAdvisorName === 'string' && doc.liveChatAdvisorName.trim()) ||
          LIVE_CHAT_ADVISOR.name
      );

      const sequenceConfig = normalizeLiveChatSequenceConfig(
        doc?.liveChatSequenceConfig,
        doc?.liveChatSequenceConfig ? doc?.liveChatDelaySeconds : DEFAULT_LIVE_CHAT_DELAY_SECONDS
      );

      const resolvedAdvisorEmail =
        (typeof doc?.liveChatAdvisorEmail === 'string' && doc.liveChatAdvisorEmail.trim()) ||
        (typeof callSetting?.advisorEmail === 'string' && callSetting.advisorEmail.trim()) ||
        (process.env.Email || process.env.SMTP_USER || '').trim();
      const resolvedCcEmail =
        (typeof doc?.liveChatCcEmail === 'string' && doc.liveChatCcEmail.trim()) ||
        (typeof callSetting?.ccEmail === 'string' && callSetting.ccEmail.trim()) ||
        (process.env.CC_EMAIL || '').trim();

      const backfillSet: Record<string, any> = {};
      if ((!doc || !doc.liveChatAdvisorEmail) && resolvedAdvisorEmail) backfillSet.liveChatAdvisorEmail = resolvedAdvisorEmail;
      if ((!doc || !doc.liveChatCcEmail) && resolvedCcEmail) backfillSet.liveChatCcEmail = resolvedCcEmail;
      if (Object.keys(backfillSet).length > 0) {
        await AppSettingModel.findOneAndUpdate(
          { key: NEW_LIVE_CHAT_CONFIG_KEY },
          {
            $set: { ...backfillSet, updatedAt: new Date() },
            $setOnInsert: { key: NEW_LIVE_CHAT_CONFIG_KEY, createdAt: new Date() },
          },
          { upsert: true }
        ).catch(() => null);
      }

      const config: NewLiveChatRuntimeConfig = {
        model:
          typeof doc?.liveChatModel === 'string' && doc.liveChatModel.trim()
            ? doc.liveChatModel.trim()
            : DEFAULT_LIVE_CHAT_MODEL,
        delayEnabled:
          typeof doc?.liveChatDelayEnabled === 'boolean'
            ? doc.liveChatDelayEnabled
            : DEFAULT_LIVE_CHAT_DELAY_ENABLED,
        delaySeconds: sequenceConfig.interactedDelaySeconds,
        typingSpeedCps:
          typeof doc?.liveChatTypingSpeedCps === 'number'
            ? Math.min(Math.max(doc.liveChatTypingSpeedCps, 10), 100)
            : DEFAULT_TYPING_SPEED_CPS,
        bubbleDelaySeconds:
          typeof doc?.liveChatBubbleDelaySeconds === 'number'
            ? Math.min(Math.max(doc.liveChatBubbleDelaySeconds, 0.3), 10)
            : DEFAULT_BUBBLE_DELAY_SECONDS,
        preTypingDelaySeconds:
          typeof doc?.liveChatPreTypingDelaySeconds === 'number'
            ? Math.min(Math.max(doc.liveChatPreTypingDelaySeconds, 0), 10)
            : DEFAULT_PRE_TYPING_DELAY_SECONDS,
        inactivitySeconds: sequenceConfig.postInteractionInactivitySeconds,
        sequenceConfig,
        advisorPersona: LIVE_CHAT_ADVISOR.persona,
        advisorName: resolvedAdvisorName,
        advisorEmail: resolvedAdvisorEmail,
        ccEmail: resolvedCcEmail,
        voiceAgentId: activeVoiceAgentId,
        voiceAgentName,
        outboundPhoneNumberId: activePhoneId,
        outboundPhoneNumber,
        availableAgents,
        availablePhoneNumbers,
      };

      globalThis.__newLiveChatRuntimeCache = { config, fetchedAt: Date.now() };
      return config;
    } catch (err) {
      console.warn('[NewLiveChatConfig] Falling back to defaults:', err);
      return buildFallbackRuntimeConfig();
    } finally {
      globalThis.__newLiveChatRuntimeInFlight = undefined;
    }
  })();

  globalThis.__newLiveChatRuntimeInFlight = fetchPromise;
  return fetchPromise;
}

export async function saveLiveChatRuntimeConfig(input: {
  model: string;
  delayEnabled: boolean;
  delaySeconds: number;
  typingSpeedCps?: number;
  bubbleDelaySeconds: number;
  preTypingDelaySeconds?: number;
  inactivitySeconds?: number;
  sequenceConfig?: Partial<LiveChatSequenceConfig>;
  voiceAgentId?: string;
  voiceAgentName?: string;
  outboundPhoneNumberId?: string;
  outboundPhoneNumber?: string;
  advisorPersona?: LiveChatAdvisorPersona;
  advisorName?: string;
  advisorEmail?: string;
  ccEmail?: string;
}): Promise<{ success: boolean; config?: NewLiveChatRuntimeConfig; error?: string }> {
  try {
    await connectDB();
    const existingDoc =
      input.advisorEmail === undefined || input.ccEmail === undefined
        ? ((await AppSettingModel.findOne({ key: NEW_LIVE_CHAT_CONFIG_KEY }).lean()) as any)
        : null;

    const cleanModel = (input.model || DEFAULT_LIVE_CHAT_MODEL).trim() || DEFAULT_LIVE_CHAT_MODEL;
    const cleanDelayEnabled = Boolean(input.delayEnabled);
    const syncedSequence = normalizeLiveChatSequenceConfig(
      {
        ...(input.sequenceConfig || {}),
        ...(input.sequenceConfig?.interactedDelaySeconds === undefined && typeof input.delaySeconds === 'number'
          ? { interactedDelaySeconds: input.delaySeconds }
          : {}),
        ...(input.sequenceConfig?.postInteractionInactivitySeconds === undefined && typeof input.inactivitySeconds === 'number'
          ? { postInteractionInactivitySeconds: input.inactivitySeconds }
          : {}),
      },
      typeof input.delaySeconds === 'number' ? input.delaySeconds : DEFAULT_LIVE_CHAT_DELAY_SECONDS
    );
    const cleanDelaySeconds = Math.min(Math.max(syncedSequence.interactedDelaySeconds, 0), 120);
    const cleanTypingSpeed = Math.min(Math.max(Number(input.typingSpeedCps) || DEFAULT_TYPING_SPEED_CPS, 10), 100);
    const cleanBubbleDelay = Math.min(Math.max(Number(input.bubbleDelaySeconds) || DEFAULT_BUBBLE_DELAY_SECONDS, 0.3), 10);
    const cleanPreTypingDelay = Math.min(
      Math.max(Number(input.preTypingDelaySeconds) ?? DEFAULT_PRE_TYPING_DELAY_SECONDS, 0),
      10
    );
    const cleanVoiceAgentId = input.voiceAgentId?.trim() || DEFAULT_VOICE_AGENT_ID;
    const cleanVoiceAgentName = resolveLiveChatVoiceAgentName(input.voiceAgentName);
    const cleanAdvisorName = resolveLiveChatAdvisorName(
      deriveAdvisorNameFromAgentName(cleanVoiceAgentName) || input.advisorName
    );
    const cleanOutboundPhoneId = input.outboundPhoneNumberId?.trim() || DEFAULT_OUTBOUND_PHONE_ID;
    const cleanOutboundPhone = input.outboundPhoneNumber?.trim() || LIVE_CHAT_ADVISOR.defaultOutboundPhone;
    const cleanAdvisorEmail =
      input.advisorEmail !== undefined
        ? input.advisorEmail.trim() || (process.env.Email || process.env.SMTP_USER || '').trim()
        : (
            (typeof existingDoc?.liveChatAdvisorEmail === 'string' && existingDoc.liveChatAdvisorEmail.trim()) ||
            process.env.Email ||
            process.env.SMTP_USER ||
            ''
          ).trim();
    const cleanCcEmail =
      input.ccEmail !== undefined
        ? input.ccEmail.trim()
        : (
            (typeof existingDoc?.liveChatCcEmail === 'string' && existingDoc.liveChatCcEmail.trim()) ||
            process.env.CC_EMAIL ||
            ''
          ).trim();

    await Promise.all([
      AppSettingModel.collection.updateOne(
        { key: NEW_LIVE_CHAT_CONFIG_KEY },
        {
          $set: {
            key: NEW_LIVE_CHAT_CONFIG_KEY,
            liveChatModel: cleanModel,
            liveChatDelayEnabled: cleanDelayEnabled,
            liveChatDelaySeconds: cleanDelaySeconds,
            liveChatTypingSpeedCps: cleanTypingSpeed,
            liveChatBubbleDelaySeconds: cleanBubbleDelay,
            liveChatPreTypingDelaySeconds: cleanPreTypingDelay,
            liveChatInactivitySeconds: syncedSequence.postInteractionInactivitySeconds,
            liveChatSequenceConfig: syncedSequence,
            liveChatAdvisorPersona: LIVE_CHAT_ADVISOR.persona,
            liveChatAdvisorName: cleanAdvisorName,
            liveChatAdvisorEmail: cleanAdvisorEmail,
            liveChatCcEmail: cleanCcEmail,
            liveChatVoiceAgentId: cleanVoiceAgentId,
            liveChatVoiceAgentName: cleanVoiceAgentName,
            liveChatOutboundPhoneNumberId: cleanOutboundPhoneId,
            liveChatOutboundPhoneNumber: cleanOutboundPhone,
            updatedAt: new Date(),
          },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true }
      ),
      AppSettingModel.collection.updateOne(
        { key: CHAT_DELAY_CONFIG_KEY },
        {
          $set: {
            key: CHAT_DELAY_CONFIG_KEY,
            liveChatDelayEnabled: cleanDelayEnabled,
            liveChatDelaySeconds: cleanDelaySeconds,
            chatDelayEnabled: cleanDelayEnabled,
            chatDelaySeconds: cleanDelaySeconds,
            updatedAt: new Date(),
          },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true }
      ),
      AppSettingModel.collection.updateOne(
        { key: 'chat_to_call_config' },
        {
          $set: {
            key: 'chat_to_call_config',
            liveChatAgentId: cleanVoiceAgentId,
            liveChatAgentName: cleanVoiceAgentName,
            liveChatPhoneNumberId: cleanOutboundPhoneId,
            liveChatPhoneNumber: cleanOutboundPhone,
            advisorEmail: cleanAdvisorEmail,
            ccEmail: cleanCcEmail,
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      ),
    ]);

    globalThis.__newLiveChatRuntimeCache = undefined;
    globalThis.__newLiveChatRuntimeInFlight = undefined;
    (globalThis as any).__fastRuntimeConfigCache = null;
    (globalThis as any).__chatDelayCache = {};

    const savedConfig = await getLiveChatRuntimeConfig();
    return { success: true, config: savedConfig };
  } catch (error: unknown) {
    console.error('[NewLiveChatConfig] Error saving runtime config:', error);
    return fail(error, 'Failed to save configuration');
  }
}
