import {
  DEFAULT_LIVE_STATS_DOMAIN,
  getLeadIdStr,
  getVisitorCountryBucket,
  getVisitorDomain,
  getVisitorTrafficDetails,
  hasVisitorChatted,
} from '../../new-live-chat/components/types';

export interface DomainBreakdownItem {
  domain: string;
  count: number;
  chatted: number;
  ratio: number;
}

export type CountryBucketKey = 'USA' | 'Pakistan' | 'Other';

export type CountryBucketStats = Record<CountryBucketKey, { count: number; chatted: number }>;

export interface DeviceStats {
  desktopCount: number;
  mobileCount: number;
}

/**
 * Computes visitor & chat-ratio breakdown per domain across the active date range,
 * always keeping DEFAULT_LIVE_STATS_DOMAIN first.
 */
export function computeDomainBreakdown(dateOnlyFilteredChats: any[]): DomainBreakdownItem[] {
  const domainMap = new Map<string, { domain: string; count: number; chatted: number }>();
  domainMap.set(DEFAULT_LIVE_STATS_DOMAIN, {
    domain: DEFAULT_LIVE_STATS_DOMAIN,
    count: 0,
    chatted: 0,
  });

  for (const chat of dateOnlyFilteredChats) {
    const domain = getVisitorDomain(chat);
    const entry = domainMap.get(domain) || { domain, count: 0, chatted: 0 };
    entry.count += 1;
    if (hasVisitorChatted(chat)) entry.chatted += 1;
    domainMap.set(domain, entry);
  }

  return Array.from(domainMap.values())
    .map((d) => ({
      ...d,
      ratio: d.count > 0 ? Math.round((d.chatted / d.count) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      if (a.domain === DEFAULT_LIVE_STATS_DOMAIN) return -1;
      if (b.domain === DEFAULT_LIVE_STATS_DOMAIN) return 1;
      return b.count - a.count;
    });
}

/**
 * Computes USA, Pakistan, and Other visitor buckets for the active Date + Domain range.
 */
export function computeCountryBucketStats(domainFilteredChats: any[]): CountryBucketStats {
  const buckets: CountryBucketStats = {
    USA: { count: 0, chatted: 0 },
    Pakistan: { count: 0, chatted: 0 },
    Other: { count: 0, chatted: 0 },
  };

  for (const chat of domainFilteredChats) {
    const bucket = getVisitorCountryBucket(chat);
    buckets[bucket].count += 1;
    if (hasVisitorChatted(chat)) buckets[bucket].chatted += 1;
  }

  return buckets;
}

/**
 * Computes Desktop vs Mobile visitor split for the active filtered dataset.
 */
export function computeDeviceStats(dateFilteredChats: any[]): DeviceStats {
  let desktopCount = 0;
  let mobileCount = 0;

  for (const chat of dateFilteredChats) {
    const traffic = getVisitorTrafficDetails(chat);
    if (traffic.deviceType === 'Mobile') mobileCount += 1;
    else desktopCount += 1;
  }

  return { desktopCount, mobileCount };
}

/**
 * Counts visitors who chatted at least once without yet capturing a linked Lead.
 */
export function countChattedNoLead(dateFilteredChats: any[]): number {
  let count = 0;
  for (const chat of dateFilteredChats) {
    if (hasVisitorChatted(chat) && !getLeadIdStr(chat.leadId)) {
      count += 1;
    }
  }
  return count;
}
