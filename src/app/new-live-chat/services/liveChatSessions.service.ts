import mongoose from 'mongoose';
import ChatLog from '@/models/ChatLog';
import { sanitizeChatLogs } from '@/lib/serialize';
import { resolveIpToCountry } from '@/lib/geoIp';
import { getBufferedStayOverlay } from '@/lib/stayTimeBuffer';
import { brandFilter } from '@/lib/shared/brandFilter';
import { isSessionOnBrandSite } from '@/lib/brands/brandSite';
import type { BrandKey } from '@/lib/brands';

/**
 * The dashboards only ever show the last 12 journey events (DrawerSessionMetadataCard), and the
 * drawer re-fetches the full visitor record when opened, so the list ships a short tail only.
 * This was ~2 MB of the /live-stats payload.
 */
const LIST_TIMELINE_EVENTS = 12;

export interface ChatTimeWindow {
  /** Only sessions updated at/after this time. */
  since?: Date;
  /** Only sessions updated strictly before this time. */
  before?: Date;
  /** Only sessions where the visitor wrote at least one message (the chat hub). */
  chattedOnly?: boolean;
  /**
   * Journey events shipped per session (default 12). The hub sends fewer: its drawer polls the
   * open chat's full visitor record anyway.
   */
  timelineEvents?: number;
}

export const LIVE_SESSION_FILTER = {
  $or: [
    { platform: 'web' },
    { chatType: 'Live' },
    { senderPsid: { $regex: /^new_live|^bench_|^test_dial|^web_user|^ext_live/i } },
  ],
};

function buildWindowFilter(window: ChatTimeWindow | undefined, brand: BrandKey): Record<string, unknown> {
  const updatedAt: Record<string, Date> = {};
  if (window?.since) updatedAt.$gte = window.since;
  if (window?.before) updatedAt.$lt = window.before;
  const clauses: Record<string, unknown>[] = [LIVE_SESSION_FILTER, brandFilter(brand)];
  if (Object.keys(updatedAt).length > 0) clauses.push({ updatedAt });
  if (window?.chattedOnly) clauses.push({ $or: [{ 'messages.role': 'user' }, { leadId: { $ne: null } }] });
  return { $and: clauses };
}

function extractCleanPageUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (!trimmed.toLowerCase().includes('/embed/chat')) return trimmed;
  try {
    const parsed = new URL(trimmed, 'https://ai.marketingandpublishingstudiollc.com');
    const nested =
      parsed.searchParams.get('pageUrl') ||
      parsed.searchParams.get('ref') ||
      parsed.searchParams.get('referrer');
    if (nested && !nested.toLowerCase().includes('/embed/chat')) return extractCleanPageUrl(nested);
  } catch {
    return '';
  }
  return '';
}

/** One document per senderPsid (preferring the one holding more messages), newest first. */
function dedupeBySession(rawChats: any[]): any[] {
  const bySid = new Map<string, any>();
  const unkeyed: any[] = [];
  for (const c of rawChats) {
    const sid = c.senderPsid ? String(c.senderPsid) : '';
    if (!sid) {
      unkeyed.push(c);
      continue;
    }
    const existing = bySid.get(sid);
    const existingLen = Array.isArray(existing?.messages) ? existing.messages.length : -1;
    const currentLen = Array.isArray(c.messages) ? c.messages.length : 0;
    if (!existing || currentLen > existingLen) bySid.set(sid, c);
  }
  return [...Array.from(bySid.values()), ...unkeyed].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime()
  );
}

/** Fills missing GeoIP fields for the newest sessions in the background (never blocks SSR). */
function backfillGeoInBackground(chats: any[]): void {
  void (async () => {
    for (const c of chats.slice(0, 10)) {
      const needsGeo = c.ip && c.ip !== '127.0.0.1' && (!c.country || c.country === 'Unknown' || !c.fullAddress);
      if (!needsGeo) continue;
      try {
        const geo = await resolveIpToCountry(c.ip);
        if (!geo || geo.country === 'Unknown') continue;
        await ChatLog.updateOne(
          { _id: c._id },
          {
            $set: {
              country: geo.country,
              countryCode: geo.countryCode,
              city: geo.city || '',
              region: geo.region || '',
              regionCode: geo.regionCode || '',
              postalCode: geo.postalCode || '',
              fullAddress: geo.fullAddress || '',
            },
          }
        ).catch(() => {});
      } catch {
        // Ignore GeoIP resolution error
      }
    }
  })();
}

function withCleanUrls(c: any): any {
  const pageUrl = extractCleanPageUrl(c.pageUrl) || extractCleanPageUrl(c.rawWebhookPayload?.visitor?.pageUrl);
  const referrer = extractCleanPageUrl(c.referrer) || extractCleanPageUrl(c.rawWebhookPayload?.visitor?.referrer);
  const payload = c.rawWebhookPayload;
  return {
    ...c,
    pageUrl: pageUrl || null,
    referrer: referrer || null,
    ...(payload
      ? {
          rawWebhookPayload: {
            ...payload,
            ...(payload.visitor ? { visitor: { ...payload.visitor, pageUrl, referrer } } : {}),
          },
        }
      : {}),
  };
}

/**
 * The AI analysis can be several KB per session, but list screens only read its authorName
 * (resolveVisitorDisplayName), so ship just that.
 */
function withSlimAnalysis(c: any): any {
  const analysis = c.rawWebhookPayload?.analysis;
  if (!analysis || typeof analysis !== 'object') return c;
  const slim = analysis.authorName ? { authorName: analysis.authorName } : undefined;
  return { ...c, rawWebhookPayload: { ...c.rawWebhookPayload, analysis: slim } };
}

/** Overlays the in-memory stay-time buffer (fresher than MongoDB by up to 15 s). */
function withBufferedStay(c: any): any {
  const buffered = getBufferedStayOverlay(c.senderPsid);
  if (!buffered) return c;
  const visitor = c.rawWebhookPayload?.visitor || {};
  const mergedStay = Math.max(Number(c.stayDurationSeconds || 0), buffered.stayDurationSeconds);
  const existingTimeline = Array.isArray(visitor.visitorTimeline) ? visitor.visitorTimeline : [];
  const timeline = buffered.pendingTimelineEvents?.length
    ? [...existingTimeline, ...buffered.pendingTimelineEvents].slice(-LIST_TIMELINE_EVENTS)
    : existingTimeline;
  const lastSeenAt = buffered.lastSeenAt.toISOString();

  return {
    ...c,
    stayDurationSeconds: mergedStay,
    lastSeenAt,
    rawWebhookPayload: {
      ...(c.rawWebhookPayload || {}),
      visitor: {
        ...visitor,
        stayDurationSeconds: mergedStay,
        lastSeenAt,
        isOnline: buffered.isOnline,
        hasInteracted: Boolean(visitor.hasInteracted || buffered.hasInteracted),
        exitReason: buffered.exitReason || visitor.exitReason,
        engagementOutcome: buffered.engagementOutcome || visitor.engagementOutcome,
        visitorTimeline: timeline,
      },
    },
  };
}

export function collectLinkedLeadIds(rawChats: any[]): string[] {
  return Array.from(
    new Set(
      rawChats
        .map((c: any) => (c.leadId?._id || c.leadId)?.toString())
        .filter((id: any) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id))
    )
  );
}

/** Shapes raw ChatLog docs for dashboard lists: one per session, clean URLs, live stay time. */
export function shapeSessionsForList(rawChats: any[]): any[] {
  return sanitizeChatLogs(dedupeBySession(rawChats)).map(shapeOne);
}

function shapeOne(c: any): any {
  return withBufferedStay(withCleanUrls(withSlimAnalysis(c)));
}

/**
 * Website Live Chat / visitor sessions (no Meta/IG), optionally limited to a time window,
 * shaped for the dashboard list. Returns the raw docs too, for linked-lead lookups.
 */
export async function fetchLiveChatSessions(
  window: ChatTimeWindow | undefined,
  brand: BrandKey
): Promise<{
  chats: any[];
  linkedLeadIds: string[];
}> {
  const rawChats = await ChatLog.find(buildWindowFilter(window, brand))
    .slice('rawWebhookPayload.visitor.visitorTimeline', -(window?.timelineEvents ?? LIST_TIMELINE_EVENTS))
    .populate('leadId')
    .sort({ updatedAt: -1 })
    .lean();

  const unique = dedupeBySession(rawChats as any[]);
  backfillGeoInBackground(unique);

  return {
    chats: sanitizeChatLogs(unique)
      .map(shapeOne)
      .filter((c: any) => isSessionOnBrandSite(c, brand)),
    linkedLeadIds: collectLinkedLeadIds(unique),
  };
}
