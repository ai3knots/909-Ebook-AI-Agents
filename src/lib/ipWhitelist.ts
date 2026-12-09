import net from 'node:net';
import connectDB from '@/lib/mongodb';
import AppSettingModel from '@/models/AppSetting';

export interface IpWhitelistEntry {
  ip: string;
  label?: string;
  addedAt: string;
}

export interface IpWhitelistConfig {
  enabled: boolean;
  allowedIps: IpWhitelistEntry[];
}

const IP_WHITELIST_SETTING_KEY = 'ip_whitelist_config';
const CACHE_TTL_MS = 5000;

declare global {
  // eslint-disable-next-line no-var
  var __mphIpWhitelistCache: { config: IpWhitelistConfig; expiresAt: number } | undefined;
}

/**
 * Normalizes IPv4/IPv6 addresses (unwrapping IPv4-mapped IPv6 prefixes like ::ffff:1.2.3.4).
 */
export function normalizeIpAddress(rawIp: string): string {
  const trimmed = (rawIp || '').trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const inner = trimmed.slice(7).trim();
    if (net.isIPv4(inner)) return inner;
  }
  return trimmed.toLowerCase();
}

/**
 * Extracts and normalizes the client IP address from reverse proxy / CDN headers.
 */
export function extractRequestClientIp(headers: Headers): string {
  const cfIp = headers.get('cf-connecting-ip');
  if (cfIp) return normalizeIpAddress(cfIp);

  const realIp = headers.get('x-real-ip');
  if (realIp) return normalizeIpAddress(realIp);

  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return normalizeIpAddress(first);
  }

  return '';
}

/**
 * Validates an IPv4, IPv6, or IPv4 CIDR string (e.g. "203.0.113.10" or "203.0.113.0/24").
 */
export function isValidIpOrCidr(value: string): boolean {
  const trimmed = (value || '').trim();
  if (!trimmed) return false;

  if (trimmed.includes('/')) {
    const [base, prefixStr, extra] = trimmed.split('/');
    if (extra !== undefined) return false;
    const normBase = normalizeIpAddress(base);
    if (!net.isIPv4(normBase)) return false;
    const prefix = Number(prefixStr);
    return Number.isInteger(prefix) && prefix >= 0 && prefix <= 32 && /^\d+$/.test(prefixStr);
  }

  return net.isIP(normalizeIpAddress(trimmed)) !== 0;
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function matchesCidrOrExact(clientIp: string, ruleIp: string): boolean {
  const normClient = normalizeIpAddress(clientIp);
  const normRule = normalizeIpAddress(ruleIp);
  if (!normClient || !normRule) return false;

  if (normRule.includes('/')) {
    const [base, prefixStr] = normRule.split('/');
    const prefix = Number(prefixStr);
    if (!net.isIPv4(normClient) || !net.isIPv4(base) || !Number.isInteger(prefix)) {
      return false;
    }
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ipv4ToInt(normClient) & mask) === (ipv4ToInt(base) & mask);
  }

  return normClient === normRule;
}

/**
 * Returns true if the request IP is loopback (localhost) or matches an entry in `allowedIps`.
 */
export function isIpAllowedByList(clientIp: string, allowedIps: IpWhitelistEntry[]): boolean {
  const norm = normalizeIpAddress(clientIp);
  if (!norm) return false;

  // Always allow local loopback so internal server calls & local Inngest/dev remain functional
  if (norm === '127.0.0.1' || norm === '::1' || norm === 'localhost') {
    return true;
  }

  return allowedIps.some((entry) => matchesCidrOrExact(norm, entry.ip));
}

export function invalidateIpWhitelistCache(): void {
  globalThis.__mphIpWhitelistCache = undefined;
}

/**
 * Loads IP whitelist configuration from MongoDB AppSetting with a 5-second in-memory cache.
 */
export async function getIpWhitelistConfig(): Promise<IpWhitelistConfig> {
  const cached = globalThis.__mphIpWhitelistCache;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.config;
  }

  try {
    await connectDB();
    const doc: any = await AppSettingModel.findOne({ key: IP_WHITELIST_SETTING_KEY }).lean();
    const rawIps: any[] = Array.isArray(doc?.allowedIps) ? doc.allowedIps : [];
    const config: IpWhitelistConfig = {
      enabled: Boolean(doc?.enabled),
      allowedIps: rawIps
        .filter((e) => e && typeof e.ip === 'string' && e.ip.trim())
        .map((e) => ({
          ip: normalizeIpAddress(e.ip),
          label: e.label ? String(e.label).trim() : '',
          addedAt: e.addedAt ? new Date(e.addedAt).toISOString() : new Date().toISOString(),
        })),
    };
    globalThis.__mphIpWhitelistCache = {
      config,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };
    return config;
  } catch (err) {
    console.warn('⚠️ [IpWhitelist] Failed to load config from MongoDB:', err);
    return { enabled: false, allowedIps: [] };
  }
}

/**
 * Persists updated IP whitelist settings and refreshes the in-memory cache immediately.
 */
export async function saveIpWhitelistConfig(next: IpWhitelistConfig): Promise<IpWhitelistConfig> {
  await connectDB();
  const clean: IpWhitelistConfig = {
    enabled: Boolean(next.enabled),
    allowedIps: (next.allowedIps || []).map((entry) => ({
      ip: normalizeIpAddress(entry.ip),
      label: entry.label ? String(entry.label).trim() : '',
      addedAt: entry.addedAt || new Date().toISOString(),
    })),
  };

  await AppSettingModel.findOneAndUpdate(
    { key: IP_WHITELIST_SETTING_KEY },
    {
      $set: {
        key: IP_WHITELIST_SETTING_KEY,
        enabled: clean.enabled,
        allowedIps: clean.allowedIps,
      },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
  );

  globalThis.__mphIpWhitelistCache = {
    config: clean,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  return clean;
}

