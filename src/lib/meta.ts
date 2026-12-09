import axios from 'axios';

const META_API_TOKEN = process.env.META_API;

declare global {
  // eslint-disable-next-line no-var
  var __metaRecentBotMids: Map<string, number> | undefined;
  // eslint-disable-next-line no-var
  var __metaRecentCrmMids: Map<string, number> | undefined;
}

const recentBotMids = globalThis.__metaRecentBotMids || new Map<string, number>();
const recentCrmMids = globalThis.__metaRecentCrmMids || new Map<string, number>();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__metaRecentBotMids = recentBotMids;
  globalThis.__metaRecentCrmMids = recentCrmMids;
}

const MID_TTL_MS = 10 * 60 * 1000; // 10 minutes

function pruneMidMap(map: Map<string, number>) {
  const threshold = Date.now() - MID_TTL_MS;
  for (const [id, timestamp] of map.entries()) {
    if (timestamp < threshold) {
      map.delete(id);
    }
  }
}

export function recordBotMessageId(mid: string) {
  if (!mid) return;
  recentBotMids.set(mid, Date.now());
  pruneMidMap(recentBotMids);
}

export function recordCrmAdminMessageId(mid: string) {
  if (!mid) return;
  recentCrmMids.set(mid, Date.now());
  pruneMidMap(recentCrmMids);
}

export function isRecentBotMid(mid?: string): boolean {
  if (!mid) return false;
  return recentBotMids.has(mid);
}

export function isRecentCrmAdminMid(mid?: string): boolean {
  if (!mid) return false;
  return recentCrmMids.has(mid);
}

export function isRecentOutboundAppMid(mid?: string): boolean {
  if (!mid) return false;
  return recentBotMids.has(mid) || recentCrmMids.has(mid);
}

/**
 * Sends a text message to a user via the Meta Graph API.
 * @param psid The Page Scoped User ID of the recipient.
 * @param text The text message to send.
 * @param tag Optional message tag (e.g. 'HUMAN_AGENT').
 * @param customToken Optional custom token to override env vars.
 * @param platform Platform ('messenger' | 'instagram').
 * @param sourceType Whether sent by Emma AI ('bot') or CRM consultant ('admin').
 */
export async function sendMessageToMeta(
  psid: string,
  text: string,
  tag?: string,
  customToken?: string,
  platform: 'messenger' | 'instagram' = 'messenger',
  sourceType: 'bot' | 'admin' = 'bot'
) {
  // Strict separation: Messenger MUST use META_API (Page token). Instagram uses INSTAGRAM_META_API.
  const token = customToken || (
    platform === 'instagram'
      ? (process.env.INSTAGRAM_META_API || process.env.META_API || META_API_TOKEN)
      : (process.env.META_API || META_API_TOKEN)
  );

  if (!token) {
    console.error(`Missing ${platform} token in environment variables.`);
    return { success: false, error: `Missing ${platform} token` };
  }

  // Tokens starting with 'IG' must use graph.instagram.com.
  // Page tokens (starting with 'EAA') must use graph.facebook.com even for Instagram messages.
  const isIgDomain = token.startsWith('IG');
  const url = isIgDomain
    ? `https://graph.instagram.com/v21.0/me/messages?access_token=${token}`
    : `https://graph.facebook.com/v21.0/me/messages?access_token=${token}`;

  try {
    const payload: any = {
      recipient: {
        id: psid,
      },
      message: {
        text: text,
      },
      messaging_type: tag ? 'MESSAGE_TAG' : 'RESPONSE',
    };

    // Messenger supports custom metadata tag returned in echo webhooks
    if (platform === 'messenger') {
      payload.message.metadata = sourceType === 'admin' ? 'CRM_ADMIN' : 'EMMA_AI_AGENT';
    }

    if (tag) {
      payload.tag = tag;
    }

    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    const mid = response.data?.message_id;
    if (mid) {
      if (sourceType === 'admin') {
        recordCrmAdminMessageId(mid);
      } else {
        recordBotMessageId(mid);
      }
    }

    return {
      success: true,
      data: response.data,
    };
  } catch (error: any) {
    const errData = error.response?.data;
    // If standard RESPONSE failed because message is outside 24-hr window, auto-retry with HUMAN_AGENT tag
    if (!tag && errData?.error?.code === 10) {
      console.log(`Standard 24h window elapsed for ${psid}, attempting HUMAN_AGENT tag delivery...`);
      return sendMessageToMeta(psid, text, 'HUMAN_AGENT', customToken, platform, sourceType);
    }

    console.error(`Error sending message to Meta (${platform}):`, errData || error.message);
    return {
      success: false,
      error: errData || error.message,
    };
  }
}

/**
 * Sends a sender action (like typing indicators) to a user via the Meta Graph API.
 * @param psid The Page Scoped User ID of the recipient.
 * @param action The action to send ('typing_on', 'typing_off', 'mark_seen').
 */
export async function sendSenderActionToMeta(
  psid: string,
  action: 'typing_on' | 'typing_off' | 'mark_seen',
  customToken?: string,
  platform: 'messenger' | 'instagram' = 'messenger'
) {
  const token = customToken || (
    platform === 'instagram'
      ? (process.env.INSTAGRAM_META_API || process.env.META_API || META_API_TOKEN)
      : (process.env.META_API || META_API_TOKEN)
  );

  if (!token) {
    console.error(`Missing ${platform} token in environment variables.`);
    return { success: false, error: `Missing ${platform} token` };
  }

  try {
    const isIgDomain = token.startsWith('IG');
    const url = isIgDomain
      ? `https://graph.instagram.com/v21.0/me/messages?access_token=${token}`
      : `https://graph.facebook.com/v21.0/me/messages?access_token=${token}`;

    const payload = {
      recipient: {
        id: psid,
      },
      sender_action: action,
    };

    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    console.log(`⚡ [Meta Sender Action] Successfully sent "${action}" to ${psid} (${platform})`);

    return {
      success: true,
      data: response.data,
    };
  } catch (error: any) {
    console.error(`❌ [Meta Sender Action] Failed to send "${action}" to ${psid} (${platform}):`, error.response?.data || error.message);
    return {
      success: false,
      error: error.response?.data || error.message,
    };
  }
}

/**
 * Calculates a natural, human-like typing delay based on message character count.
 * Average human typing speed on chat is ~250-350 characters/minute (~25-35ms per character).
 * 
 * @param text The message string to be sent
 * @param isFollowUp Whether this is a second/follow-up bubble in a multi-message turn
 * @returns Delay in milliseconds
 */
export function calculateTypingDelayMs(text: string, isFollowUp: boolean = false): number {
  const charCount = (text || '').trim().length;

  if (isFollowUp) {
    // Follow-up bubbles: ~1400ms base + 25ms per char, bounded between 1800ms and 5000ms
    const delay = 1400 + charCount * 25;
    return Math.min(Math.max(delay, 1800), 5000);
  }

  // Primary reply bubble: ~2000ms base + 30ms per char, bounded between 2500ms and 7500ms
  const delay = 2000 + charCount * 30;
  return Math.min(Math.max(delay, 2500), 7500);
}

/**
 * Ensures the 'typing_on' indicator is displayed and maintained for the specified duration.
 * Periodically refreshes 'typing_on' every 6000ms so Meta Messenger does not dismiss
 * the typing dots during longer delays (e.g. 30s+ flat delay).
 */
export async function waitWithTypingIndicator(
  psid: string,
  durationMs: number,
  platform: 'messenger' | 'instagram' = 'messenger',
  customToken?: string
): Promise<void> {
  if (durationMs <= 0) return;

  // Immediately turn on typing indicator
  await sendSenderActionToMeta(psid, 'typing_on', customToken, platform);

  const refreshIntervalMs = 6000;
  let remainingMs = durationMs;

  while (remainingMs > 0) {
    const chunk = Math.min(remainingMs, refreshIntervalMs);
    await new Promise((resolve) => setTimeout(resolve, chunk));
    remainingMs -= chunk;
    if (remainingMs > 0) {
      await sendSenderActionToMeta(psid, 'typing_on', customToken, platform);
    }
  }
}

/**
 * Sends a media attachment (image, pdf, document) to a user via Meta Graph API.
 * @param psid Page Scoped User ID of recipient.
 * @param attachmentUrl Publicly accessible URL of the file/image.
 * @param type Type of attachment ('image' | 'file' | 'audio' | 'video').
 * @param tag Optional message tag (e.g. 'HUMAN_AGENT').
 * @param platform Platform ('messenger' | 'instagram').
 */
export async function sendAttachmentToMeta(
  psid: string,
  attachmentUrl: string,
  type: 'image' | 'file' | 'audio' | 'video' = 'image',
  tag?: string,
  customToken?: string,
  platform: 'messenger' | 'instagram' = 'messenger',
  sourceType: 'bot' | 'admin' = 'admin'
) {
  const token = customToken || (
    platform === 'instagram'
      ? (process.env.INSTAGRAM_META_API || process.env.META_API || META_API_TOKEN)
      : (process.env.META_API || META_API_TOKEN)
  );

  if (!token) {
    console.error(`Missing ${platform} token in environment variables.`);
    return { success: false, error: `Missing ${platform} token` };
  }

  const isIgDomain = token.startsWith('IG');
  const url = isIgDomain
    ? `https://graph.instagram.com/v21.0/me/messages?access_token=${token}`
    : `https://graph.facebook.com/v21.0/me/messages?access_token=${token}`;

  try {
    const payload: any = {
      recipient: {
        id: psid,
      },
      message: {
        attachment: {
          type,
          payload: {
            url: attachmentUrl,
            is_reusable: true,
          },
        },
      },
      messaging_type: tag ? 'MESSAGE_TAG' : 'RESPONSE',
    };
    if (tag) {
      payload.tag = tag;
    }

    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    const mid = response.data?.message_id;
    if (mid) {
      if (sourceType === 'admin') {
        recordCrmAdminMessageId(mid);
      } else {
        recordBotMessageId(mid);
      }
    }

    return {
      success: true,
      data: response.data,
    };
  } catch (error: any) {
    const errData = error.response?.data;
    if (!tag && errData?.error?.code === 10) {
      console.log(`Standard 24h window elapsed for attachment to ${psid}, retrying with HUMAN_AGENT tag...`);
      return sendAttachmentToMeta(psid, attachmentUrl, type, 'HUMAN_AGENT', customToken, platform, sourceType);
    }

    console.error(`Error sending attachment to Meta (${platform}):`, errData || error.message);
    return {
      success: false,
      error: errData || error.message,
    };
  }
}

/**
 * Sends or removes an emoji reaction on a Meta message via Graph API.
 */
export async function sendReactionToMeta(
  psid: string,
  mid: string,
  emoji: string,
  action: 'react' | 'unreact' = 'react',
  customToken?: string,
  platform: 'messenger' | 'instagram' = 'messenger'
) {
  if (!mid) {
    return { success: false, error: 'No mid provided for reaction' };
  }

  const token = customToken || (
    platform === 'instagram'
      ? (process.env.INSTAGRAM_META_API || process.env.META_API || META_API_TOKEN)
      : (process.env.META_API || META_API_TOKEN)
  );

  if (!token) {
    console.error(`Missing ${platform} token in environment variables for reaction.`);
    return { success: false, error: `Missing ${platform} token` };
  }

  const isIgDomain = token.startsWith('IG');
  const url = isIgDomain
    ? `https://graph.instagram.com/v21.0/me/messages?access_token=${token}`
    : `https://graph.facebook.com/v21.0/me/messages?access_token=${token}`;

  try {
    const payload = {
      recipient: { id: psid },
      message: {
        reaction: {
          mid,
          action,
          emoji,
        },
      },
    };

    const response = await axios.post(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    return { success: true, data: response.data };
  } catch (error: any) {
    const errData = error.response?.data;
    console.warn(`[sendReactionToMeta] Could not deliver reaction to Meta (${platform}):`, errData || error.message);
    return { success: false, error: errData || error.message };
  }
}

