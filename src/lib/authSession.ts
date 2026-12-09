import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';

const AUTH_SESSION_VERSION_KEY = 'auth_session_version_config';
const CACHE_TTL_MS = 3000;

declare global {
  // eslint-disable-next-line no-var
  var __mphSessionVersionCache: { version: number; expiresAt: number } | undefined;
}

export function invalidateSessionVersionCache(): void {
  globalThis.__mphSessionVersionCache = undefined;
}

/**
 * Loads the active auth session version from MongoDB AppSetting with a short in-memory cache.
 * Any token whose `sv` claim does not match this version is treated as expired/invalid.
 */
export async function getActiveSessionVersion(): Promise<number> {
  const cached = globalThis.__mphSessionVersionCache;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.version;
  }

  try {
    await connectDB();
    const doc: any = await AppSettingModel.findOne({ key: AUTH_SESSION_VERSION_KEY }).lean();
    const version =
      typeof doc?.sessionVersion === 'number' && Number.isFinite(doc.sessionVersion)
        ? doc.sessionVersion
        : 1;

    globalThis.__mphSessionVersionCache = {
      version,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return version;
  } catch (err) {
    console.warn('⚠️ [AuthSession] Failed to load session version from MongoDB:', err);
    return 1;
  }
}

/**
 * Increments the active session version in MongoDB, immediately invalidating all
 * previously issued admin session cookies across every browser/device.
 */
export async function bumpActiveSessionVersion(): Promise<number> {
  await connectDB();
  const existing: any = await AppSettingModel.findOne({ key: AUTH_SESSION_VERSION_KEY }).lean();
  const current =
    typeof existing?.sessionVersion === 'number' && Number.isFinite(existing.sessionVersion)
      ? existing.sessionVersion
      : 1;
  const nextVersion = current + 1;

  await AppSettingModel.findOneAndUpdate(
    { key: AUTH_SESSION_VERSION_KEY },
    {
      $set: {
        key: AUTH_SESSION_VERSION_KEY,
        sessionVersion: nextVersion,
        rotatedAt: new Date(),
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  globalThis.__mphSessionVersionCache = {
    version: nextVersion,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  return nextVersion;
}

