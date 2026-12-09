import {
  isEmmaAutoReplyEnabled,
  setEmmaAutoReplyEnabled,
  isEmmaChannelEnabled,
  setEmmaChannelEnabled,
} from '@/lib/emmaSettings';
import { fail, getErrorMessage, ok } from '@/lib/shared';

/**
 * Fetch the global Emma auto-reply toggle state
 */
export async function getEmmaGlobalStatus() {
  try {
    const enabled = await isEmmaAutoReplyEnabled();
    return ok({ enabled });
  } catch (error: unknown) {
    return { success: false as const, enabled: true, error: getErrorMessage(error, 'Failed to load Emma status') };
  }
}

/**
 * Fetch channel-specific status (Messenger, Web Live Chat, Instagram, Global)
 */
export async function getEmmaChannelStatus() {
  try {
    const [messenger, liveChat, instagram, global] = await Promise.all([
      isEmmaChannelEnabled('messenger'),
      isEmmaChannelEnabled('web'),
      isEmmaChannelEnabled('instagram'),
      isEmmaAutoReplyEnabled(),
    ]);
    return ok({
      messengerEnabled: messenger,
      liveChatEnabled: liveChat,
      instagramEnabled: instagram,
      globalEnabled: global,
    });
  } catch (error: unknown) {
    return {
      success: false as const,
      messengerEnabled: true,
      liveChatEnabled: true,
      instagramEnabled: true,
      globalEnabled: true,
      error: getErrorMessage(error, 'Failed to load Emma channel status'),
    };
  }
}

/**
 * Update the state of a specific channel switch (Messenger, Web, Instagram)
 */
export async function setEmmaChannelStatus(channel: 'messenger' | 'web' | 'instagram', enabled: boolean) {
  try {
    const next = await setEmmaChannelEnabled(channel, enabled);
    return ok({ enabled: next });
  } catch (error: unknown) {
    return fail(error, 'Failed to update channel switch');
  }
}

/**
 * Update the global Emma switch
 */
export async function setEmmaGlobalStatus(enabled: boolean) {
  try {
    const next = await setEmmaAutoReplyEnabled(enabled);
    return ok({ enabled: next });
  } catch (error: unknown) {
    return fail(error, 'Failed to update global Emma switch');
  }
}
