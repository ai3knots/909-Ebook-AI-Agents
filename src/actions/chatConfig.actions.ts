'use server';

import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';
import { revalidatePath } from 'next/cache';
import { getErrorMessage } from '@/lib/shared';
import {
  CHAT_DELAY_CONFIG_KEY,
  DEFAULT_DELAY_SECONDS,
  DEFAULT_DELAY_ENABLED,
  ChatDelayConfig,
  calculatePhaseSplit,
} from '@/lib/chatConfig';

export type { ChatDelayConfig };

// In-memory cache for ultra-fast webhook debouncer access
declare global {
  // eslint-disable-next-line no-var
  var __chatDelayCache: Record<string, { delayEnabled: boolean; delaySeconds: number; lastFetchedAt: number }> | undefined;
}

/**
 * Fast cached reader for webhooks and background processes.
 */
export async function getLiveChatDelayConfig(channel?: 'live' | 'smm'): Promise<{ delayEnabled: boolean; delaySeconds: number }> {
  const cacheKey = channel || 'global';
  const cached = globalThis.__chatDelayCache?.[cacheKey];
  if (cached && Date.now() - cached.lastFetchedAt < 15000) {
    return { delayEnabled: cached.delayEnabled, delaySeconds: cached.delaySeconds };
  }

  try {
    await connectDB();
    const doc = await AppSettingModel.findOne({ key: CHAT_DELAY_CONFIG_KEY }).lean();

    let delayEnabled = DEFAULT_DELAY_ENABLED;
    let delaySeconds = DEFAULT_DELAY_SECONDS;

    if (channel === 'live') {
      delayEnabled = doc?.liveChatDelayEnabled !== undefined ? doc.liveChatDelayEnabled : (doc?.chatDelayEnabled ?? DEFAULT_DELAY_ENABLED);
      delaySeconds = typeof doc?.liveChatDelaySeconds === 'number' ? doc.liveChatDelaySeconds : 20;
    } else if (channel === 'smm') {
      delayEnabled = doc?.smmChatDelayEnabled !== undefined ? doc.smmChatDelayEnabled : (doc?.chatDelayEnabled ?? DEFAULT_DELAY_ENABLED);
      delaySeconds = typeof doc?.smmChatDelaySeconds === 'number' ? doc.smmChatDelaySeconds : DEFAULT_DELAY_SECONDS;
    } else {
      delayEnabled = doc?.chatDelayEnabled !== undefined ? doc.chatDelayEnabled : DEFAULT_DELAY_ENABLED;
      delaySeconds = typeof doc?.chatDelaySeconds === 'number' ? doc.chatDelaySeconds : DEFAULT_DELAY_SECONDS;
    }

    if (!globalThis.__chatDelayCache) {
      globalThis.__chatDelayCache = {};
    }
    globalThis.__chatDelayCache[cacheKey] = {
      delayEnabled,
      delaySeconds,
      lastFetchedAt: Date.now(),
    };

    return { delayEnabled, delaySeconds };
  } catch (e) {
    console.warn('[ChatConfig] Error fetching delay config, falling back to default:', e);
    return {
      delayEnabled: DEFAULT_DELAY_ENABLED,
      delaySeconds: channel === 'live' ? 20 : DEFAULT_DELAY_SECONDS,
    };
  }
}

/**
 * Fetches the active Chat Delay Configuration from MongoDB for a channel.
 */
export async function getChatDelayConfig(channel?: 'live' | 'smm'): Promise<ChatDelayConfig> {
  try {
    const { delayEnabled, delaySeconds } = await getLiveChatDelayConfig(channel);
    const { silentSeconds, typingSeconds } = calculatePhaseSplit(delaySeconds);

    return {
      success: true,
      channel,
      delayEnabled,
      delaySeconds,
      silentReadingSeconds: silentSeconds,
      typingSeconds,
    };
  } catch (error: unknown) {
    console.error('Error fetching chat delay config:', error);
    const fallbackSecs = channel === 'live' ? 20 : DEFAULT_DELAY_SECONDS;
    const { silentSeconds, typingSeconds } = calculatePhaseSplit(fallbackSecs);
    return {
      success: false,
      channel,
      delayEnabled: DEFAULT_DELAY_ENABLED,
      delaySeconds: fallbackSecs,
      silentReadingSeconds: silentSeconds,
      typingSeconds,
      error: getErrorMessage(error, 'Failed to fetch chat delay config'),
    };
  }
}

/**
 * Saves the Chat Delay Configuration into MongoDB and clears the in-memory cache.
 */
export async function saveChatDelayConfig({
  delayEnabled,
  delaySeconds,
  channel,
}: {
  delayEnabled: boolean;
  delaySeconds: number;
  channel?: 'live' | 'smm';
}): Promise<ChatDelayConfig> {
  try {
    await connectDB();

    const clampedSeconds = Math.min(Math.max(Number(delaySeconds) || 0, 0), 60);

    const updateFields: Record<string, any> = {
      key: CHAT_DELAY_CONFIG_KEY,
    };

    if (channel === 'live') {
      updateFields.liveChatDelayEnabled = Boolean(delayEnabled);
      updateFields.liveChatDelaySeconds = clampedSeconds;
    } else if (channel === 'smm') {
      updateFields.smmChatDelayEnabled = Boolean(delayEnabled);
      updateFields.smmChatDelaySeconds = clampedSeconds;
    }

    // Always keep general setting updated as fallback
    updateFields.chatDelayEnabled = Boolean(delayEnabled);
    updateFields.chatDelaySeconds = clampedSeconds;

    const updated = await AppSettingModel.findOneAndUpdate(
      { key: CHAT_DELAY_CONFIG_KEY },
      { $set: updateFields },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    if (channel === 'live') {
      await AppSettingModel.collection.updateOne(
        { key: 'new_live_chat_runtime_config' },
        {
          $set: {
            liveChatDelayEnabled: Boolean(delayEnabled),
            liveChatDelaySeconds: clampedSeconds,
            'liveChatSequenceConfig.interactedDelaySeconds': clampedSeconds,
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );
      (globalThis as any).__newLiveChatRuntimeCache = undefined;
      (globalThis as any).__newLiveChatRuntimeInFlight = undefined;
      (globalThis as any).__fastRuntimeConfigCache = null;
    }

    // Clear and refresh in-memory cache
    globalThis.__chatDelayCache = {};

    try {
      revalidatePath('/chat-to-call');
      revalidatePath('/new-live-chat');
      revalidatePath('/new-live-chat/settings');
      revalidatePath('/agent/settings');
    } catch {}

    const effectiveSeconds = channel === 'live'
      ? (updated.liveChatDelaySeconds ?? clampedSeconds)
      : channel === 'smm'
        ? (updated.smmChatDelaySeconds ?? clampedSeconds)
        : (updated.chatDelaySeconds ?? clampedSeconds);

    const effectiveEnabled = channel === 'live'
      ? (updated.liveChatDelayEnabled !== false)
      : channel === 'smm'
        ? (updated.smmChatDelayEnabled !== false)
        : (updated.chatDelayEnabled !== false);

    const { silentSeconds, typingSeconds } = calculatePhaseSplit(effectiveSeconds);

    return {
      success: true,
      channel,
      delayEnabled: effectiveEnabled,
      delaySeconds: effectiveSeconds,
      silentReadingSeconds: silentSeconds,
      typingSeconds,
    };
  } catch (error: unknown) {
    console.error('Error saving chat delay config:', error);
    return {
      success: false,
      channel,
      delayEnabled: Boolean(delayEnabled),
      delaySeconds: Number(delaySeconds) || DEFAULT_DELAY_SECONDS,
      silentReadingSeconds: 22,
      typingSeconds: 8,
      error: getErrorMessage(error, 'Failed to save chat delay config'),
    };
  }
}
