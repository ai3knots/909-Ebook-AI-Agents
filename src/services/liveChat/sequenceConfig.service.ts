import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';
import { LiveChatSequenceConfig, normalizeLiveChatSequenceConfig } from '@/lib/liveChatSequenceConfig';
import { fail, ok } from '@/lib/shared';
import { NEW_LIVE_CHAT_CONFIG_KEY } from './runtimeConfig.service';

/** Drops every cached copy of the live chat runtime config so the next request reads the DB. */
function clearRuntimeConfigCaches() {
  globalThis.__newLiveChatRuntimeCache = undefined;
  globalThis.__newLiveChatRuntimeInFlight = undefined;
  const cacheHolder = globalThis as unknown as Record<string, unknown>;
  cacheHolder.__fastRuntimeConfigCache = null;
  cacheHolder.__chatDelayCache = {};
}

/**
 * Saves only the chat sequence (opening bubble, follow-ups, interacted delay, cap). Unlike the full
 * runtime save it leaves the model, voice agent and phone settings untouched.
 */
export async function saveLiveChatSequenceConfig(input: Partial<LiveChatSequenceConfig>) {
  try {
    const sequence = normalizeLiveChatSequenceConfig(input);
    await connectDB();
    await AppSettingModel.collection.updateOne(
      { key: NEW_LIVE_CHAT_CONFIG_KEY },
      {
        $set: {
          liveChatSequenceConfig: sequence,
          liveChatDelaySeconds: sequence.interactedDelaySeconds,
          liveChatInactivitySeconds: sequence.postInteractionInactivitySeconds,
          updatedAt: new Date(),
        },
        $setOnInsert: { key: NEW_LIVE_CHAT_CONFIG_KEY, createdAt: new Date() },
      },
      { upsert: true }
    );
    clearRuntimeConfigCaches();
    return ok({ sequence });
  } catch (error: unknown) {
    console.error('[LiveChatSequence] Error saving sequence:', error);
    return fail(error, 'Failed to save the chat follow-ups');
  }
}
