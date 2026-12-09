import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';

const GLOBAL_KEY = 'messenger_emma';
const KEY_MESSENGER = 'channel_messenger_emma';
const KEY_LIVECHAT = 'channel_livechat_emma';
const KEY_INSTAGRAM = 'channel_instagram_emma';

export async function isEmmaAutoReplyEnabled(): Promise<boolean> {
  await connectDB();
  const doc = await AppSettingModel.findOne({ key: GLOBAL_KEY }).lean();
  if (!doc) return true;
  return doc.emmaAutoReplyEnabled !== false;
}

export async function isEmmaChannelEnabled(channel: 'messenger' | 'web' | 'instagram'): Promise<boolean> {
  await connectDB();
  const channelKey = channel === 'messenger' ? KEY_MESSENGER : channel === 'instagram' ? KEY_INSTAGRAM : KEY_LIVECHAT;
  const [globalDoc, channelDoc] = await Promise.all([
    AppSettingModel.findOne({ key: GLOBAL_KEY }).lean(),
    AppSettingModel.findOne({ key: channelKey }).lean(),
  ]);

  // If global is explicitly turned off, all channels are off
  if (globalDoc && globalDoc.emmaAutoReplyEnabled === false) {
    return false;
  }

  // If channel-specific setting exists, use that
  if (channelDoc) {
    return channelDoc.emmaAutoReplyEnabled !== false;
  }

  // Default to enabled
  return true;
}

export async function setEmmaChannelEnabled(channel: 'messenger' | 'web' | 'instagram', enabled: boolean): Promise<boolean> {
  await connectDB();
  const channelKey = channel === 'messenger' ? KEY_MESSENGER : channel === 'instagram' ? KEY_INSTAGRAM : KEY_LIVECHAT;
  const doc = await AppSettingModel.findOneAndUpdate(
    { key: channelKey },
    { $set: { emmaAutoReplyEnabled: enabled, key: channelKey } },
    { upsert: true, new: true }
  );

  // If enabling a channel while global was off, ensure global is active so channel can run
  if (enabled) {
    await AppSettingModel.findOneAndUpdate(
      { key: GLOBAL_KEY },
      { $set: { emmaAutoReplyEnabled: true, key: GLOBAL_KEY } },
      { upsert: true }
    );
  }

  return doc.emmaAutoReplyEnabled !== false;
}

export async function setEmmaAutoReplyEnabled(enabled: boolean): Promise<boolean> {
  await connectDB();
  await Promise.all([
    AppSettingModel.findOneAndUpdate(
      { key: GLOBAL_KEY },
      { $set: { emmaAutoReplyEnabled: enabled, key: GLOBAL_KEY } },
      { upsert: true, new: true }
    ),
    AppSettingModel.findOneAndUpdate(
      { key: KEY_MESSENGER },
      { $set: { emmaAutoReplyEnabled: enabled, key: KEY_MESSENGER } },
      { upsert: true, new: true }
    ),
    AppSettingModel.findOneAndUpdate(
      { key: KEY_LIVECHAT },
      { $set: { emmaAutoReplyEnabled: enabled, key: KEY_LIVECHAT } },
      { upsert: true, new: true }
    ),
    AppSettingModel.findOneAndUpdate(
      { key: KEY_INSTAGRAM },
      { $set: { emmaAutoReplyEnabled: enabled, key: KEY_INSTAGRAM } },
      { upsert: true, new: true }
    ),
  ]);
  return enabled;
}

/** Serialize Emma work per customer, but never block other chats. */
const sessionQueues = new Map<string, Promise<unknown>>();

export async function withChatSessionLock<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
  const previous = sessionQueues.get(sessionId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const chained = previous.catch(() => undefined).then(() => gate);
  sessionQueues.set(sessionId, chained);

  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (sessionQueues.get(sessionId) === chained) {
      sessionQueues.delete(sessionId);
    }
  }
}
