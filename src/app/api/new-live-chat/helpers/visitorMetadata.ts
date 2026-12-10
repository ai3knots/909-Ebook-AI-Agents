import ChatLogModel from '@/models/ChatLog';
import { toBrandKey, type BrandKey } from '@/lib/brands';
import LeadModel from '@/models/Lead';
import { extractClientIp, resolveIpToCountry } from '@/lib/geoIp';
import { extractAuthorNameFromMessages, isPlaceholderName } from '@/lib/authorName';
import { getBufferedStayOverlay } from '@/lib/stayTimeBuffer';
import { visitorRealtimeBus } from '@/lib/visitorRealtimeBus';

export interface VisitorGeoPayload {
  country?: string;
  countryCode?: string;
  city?: string;
  region?: string;
  regionCode?: string;
  postalCode?: string;
  fullAddress?: string;
  ip?: string;
  pageUrl?: string;
  pageTitle?: string;
  referrer?: string;
}

/**
 * Extracts the real website landing page URL and ensures internal /embed/chat iframe URLs
 * never overwrite the visitor's real pageUrl or referrer in MongoDB.
 */
export function sanitizeVisitorPageUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().includes('/embed/chat')) {
    try {
      const parsed = new URL(trimmed, 'https://ai.marketingandpublishingstudiollc.com');
      const nestedPageUrl = parsed.searchParams.get('pageUrl');
      if (nestedPageUrl && !nestedPageUrl.toLowerCase().includes('/embed/chat')) {
        return sanitizeVisitorPageUrl(nestedPageUrl);
      }
      const nestedRef = parsed.searchParams.get('ref') || parsed.searchParams.get('referrer');
      if (nestedRef && !nestedRef.toLowerCase().includes('/embed/chat')) {
        return sanitizeVisitorPageUrl(nestedRef);
      }
    } catch {
      return '';
    }
    return '';
  }
  return trimmed;
}

/**
 * Identifies internal CRM pages (excluding public embed views) so pings aren't tracked as external visitors.
 */
export function isInternalCrmPageUrl(pageUrl: string): boolean {
  return (
    (pageUrl.includes('/new-live-chat') || pageUrl.includes('/live-stats')) &&
    !pageUrl.includes('embed=true')
  );
}

/**
 * Formats an authoritative EST (America/New_York) YYYY-MM-DD date key for visitor metrics.
 */
export function formatEstDateKey(date: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Extracts UTM / Google Ads campaign parameters & device type from page URL, referrer, and User-Agent.
 */
export function parseCampaignAndDeviceFromUrl(
  pageUrl?: string,
  referrer?: string,
  userAgent?: string,
  visitorInput?: Record<string, any>
) {
  let utmSource = visitorInput?.utmSource || '';
  let utmMedium = visitorInput?.utmMedium || '';
  let utmCampaign = visitorInput?.utmCampaign || '';
  let utmTerm = visitorInput?.utmTerm || '';
  let utmContent = visitorInput?.utmContent || '';
  let gclid = visitorInput?.gclid || '';
  let fbclid = visitorInput?.fbclid || '';
  let msclkid = visitorInput?.msclkid || '';

  if (pageUrl) {
    try {
      const parsed = new URL(pageUrl, 'https://marketingandpublishingstudiollc.com');
      utmSource = utmSource || parsed.searchParams.get('utm_source') || '';
      utmMedium = utmMedium || parsed.searchParams.get('utm_medium') || '';
      utmCampaign = utmCampaign || parsed.searchParams.get('utm_campaign') || '';
      utmTerm = utmTerm || parsed.searchParams.get('utm_term') || '';
      utmContent = utmContent || parsed.searchParams.get('utm_content') || '';
      gclid = gclid || parsed.searchParams.get('gclid') || '';
      fbclid = fbclid || parsed.searchParams.get('fbclid') || '';
      msclkid = msclkid || parsed.searchParams.get('msclkid') || '';
    } catch {}
  }

  const isGoogleAds = Boolean(
    visitorInput?.isGoogleAds ||
      gclid ||
      /google|cpc|ppc|adwords/i.test(utmSource) ||
      /cpc|ppc|paid/i.test(utmMedium) ||
      /google\./i.test(referrer || '') ||
      /\/lp\//i.test(pageUrl || '')
  );

  const ua = userAgent || visitorInput?.userAgent || '';
  const deviceType =
    visitorInput?.deviceType ||
    (/Mobi|Android|iPhone|iPad|iPod/i.test(ua) ? 'Mobile' : 'Desktop');

  return {
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    utmContent,
    gclid,
    fbclid,
    msclkid,
    isGoogleAds,
    deviceType,
    userAgent: ua,
  };
}

/**
 * Extracts client IP and resolves geolocation + sanitized URL fields for the request.
 */
export async function resolveRequestGeoPayload(params: {
  request: Request;
  pageUrl: string;
  pageTitle?: string;
  referrer?: string;
  timeZoneHint?: string;
}) {
  let clientIp = extractClientIp(params.request);
  if (!clientIp) {
    clientIp = '127.0.0.1';
  }
  const geo = await resolveIpToCountry(clientIp, params.request.headers, params.timeZoneHint);
  const geoPayload: VisitorGeoPayload = {
    ip: clientIp,
    country: geo.country,
    countryCode: geo.countryCode,
    city: geo.city,
    region: geo.region,
    regionCode: geo.regionCode,
    postalCode: geo.postalCode,
    fullAddress: geo.fullAddress,
    pageUrl: params.pageUrl,
    pageTitle: params.pageTitle || '',
    referrer: params.referrer || '',
  };
  return { clientIp, geo, geoPayload };
}

/**
 * Persists optional visitor info and page/campaign metadata sent by external applications.
 */
export async function syncVisitorAndMetadata(
  sessionId: string,
  visitor?: any,
  metadata?: any,
  geo?: VisitorGeoPayload,
  options?: {
    isVisitorPingOnly?: boolean;
    event?: string;
    userAgent?: string;
    advisorName?: string;
    advisorPersona?: string;
    /** Brand stamped on the ChatLog when this call creates it (never changed afterwards). */
    brand?: BrandKey;
  }
) {
  const now = new Date();
  const updateFields: Record<string, any> = {
    lastSeenAt: now,
  };

  const cleanPageUrl = sanitizeVisitorPageUrl(geo?.pageUrl || visitor?.pageUrl);
  const cleanReferrer = sanitizeVisitorPageUrl(geo?.referrer || visitor?.referrer);

  if (geo?.ip) updateFields.ip = geo.ip;
  if (geo?.country) updateFields.country = geo.country;
  if (geo?.countryCode) updateFields.countryCode = geo.countryCode;
  if (geo?.city) updateFields.city = geo.city;
  if (geo?.region) updateFields.region = geo.region;
  if (geo?.regionCode) updateFields.regionCode = geo.regionCode;
  if (geo?.postalCode) updateFields.postalCode = geo.postalCode;
  if (geo?.fullAddress) updateFields.fullAddress = geo.fullAddress;
  if (cleanPageUrl) updateFields.pageUrl = cleanPageUrl;
  if (geo?.pageTitle) updateFields.pageTitle = geo.pageTitle;
  if (cleanReferrer) updateFields.referrer = cleanReferrer;

  const campaignMeta = parseCampaignAndDeviceFromUrl(
    cleanPageUrl,
    cleanReferrer,
    options?.userAgent,
    visitor
  );

  const visitorFields: Record<string, unknown> = {
    ...(visitor && typeof visitor === 'object' ? visitor : {}),
    ...campaignMeta,
    lastSeenAt: now.toISOString(),
    isOnline: true,
  };
  // Prevent operator conflict with $inc / $max / $push and prevent client PC clock from overwriting server timestamps
  delete visitorFields.visitCount;
  delete visitorFields.pageViews;
  delete visitorFields.stayDurationSeconds;
  delete visitorFields.incrementVisit;
  delete visitorFields.visitorTimeline;
  delete visitorFields.ipHistory;
  delete visitorFields.autoOpened;
  delete visitorFields.firstVisitedAt;
  delete visitorFields.timestamp;
  delete visitorFields.createdAt;
  delete visitorFields.updatedAt;

  if (geo?.ip) visitorFields.ip = geo.ip;
  if (geo?.country) visitorFields.country = geo.country;
  if (geo?.countryCode) visitorFields.countryCode = geo.countryCode;
  if (geo?.city) visitorFields.city = geo.city;
  if (geo?.region) visitorFields.region = geo.region;
  if (geo?.regionCode) visitorFields.regionCode = geo.regionCode;
  if (geo?.postalCode) visitorFields.postalCode = geo.postalCode;
  if (geo?.fullAddress) visitorFields.fullAddress = geo.fullAddress;
  if (cleanPageUrl) {
    visitorFields.pageUrl = cleanPageUrl;
  } else {
    delete visitorFields.pageUrl;
  }
  if (geo?.pageTitle) visitorFields.pageTitle = geo.pageTitle;
  if (cleanReferrer) {
    visitorFields.referrer = cleanReferrer;
  } else {
    delete visitorFields.referrer;
  }

  for (const [k, v] of Object.entries(visitorFields)) {
    if (v !== undefined && v !== '') {
      updateFields[`rawWebhookPayload.visitor.${k}`] = v;
    }
  }

  if (options?.event === 'widget_opened' || visitor?.widgetOpened) {
    updateFields['rawWebhookPayload.visitor.widgetOpened'] = true;
  }
  if (!options?.isVisitorPingOnly) {
    updateFields['rawWebhookPayload.visitor.chatEngaged'] = true;
  }

  if (metadata && typeof metadata === 'object') {
    for (const [mk, mv] of Object.entries(metadata)) {
      if (mv !== undefined && mv !== '') {
        updateFields[`rawWebhookPayload.metadata.${mk}`] = mv;
      }
    }
  }
  if (options?.advisorName) {
    updateFields['rawWebhookPayload.metadata.advisorName'] = options.advisorName;
  }
  if (options?.advisorPersona) {
    updateFields['rawWebhookPayload.metadata.advisorPersona'] = options.advisorPersona;
  }

  const isPageLoadEvent =
    options?.event === 'page_load' || options?.event === 'embed_mount';
  const shouldIncrementVisit =
    isPageLoadEvent && visitor?.incrementVisit !== false;
  const bufferedStay = getBufferedStayOverlay(sessionId)?.stayDurationSeconds || 0;
  const incomingStaySecs = Math.max(
    1,
    bufferedStay,
    Math.min(86400, Number(visitor?.stayDurationSeconds) || 1)
  );

  const setOnInsertFields: Record<string, any> = {
    senderPsid: sessionId,
    platform: 'web',
    chatType: 'Live',
    chatStatus: options?.isVisitorPingOnly ? 'visitor' : 'ongoing',
    chatOutcome: options?.isVisitorPingOnly ? 'Visited Page' : 'Discovery',
    conversationStage: 'DISCOVERY_PACING',
    brand: toBrandKey(options?.brand),
    'rawWebhookPayload.visitor.firstVisitedAt': now.toISOString(),
  };

  const updateDoc: Record<string, any> = {
    $setOnInsert: setOnInsertFields,
    $set: updateFields,
    $max: {
      stayDurationSeconds: incomingStaySecs,
      'rawWebhookPayload.visitor.stayDurationSeconds': incomingStaySecs,
    },
  };

  if (options?.event) {
    updateDoc.$push = {
      'rawWebhookPayload.visitor.visitorTimeline': {
        $each: [
          {
            event: options.event,
            timestamp: now.toISOString(),
            staySeconds: incomingStaySecs,
            ...(cleanPageUrl ? { pageUrl: cleanPageUrl } : {}),
            ...(visitor?.tabId ? { tabId: String(visitor.tabId) } : {}),
            ...(geo?.ip ? { ip: geo.ip } : {}),
          },
        ],
        $slice: -50,
      },
    };
    if (geo?.ip) {
      updateDoc.$addToSet = {
        'rawWebhookPayload.visitor.ipHistory': {
          ip: geo.ip,
          country: geo.country || '',
          city: geo.city || '',
        },
      };
    }
  }

  if (shouldIncrementVisit) {
    updateDoc.$inc = {
      visitCount: 1,
      'rawWebhookPayload.visitor.visitCount': 1,
      'rawWebhookPayload.visitor.pageViews': 1,
    };
  } else if (isPageLoadEvent) {
    setOnInsertFields.visitCount = 1;
    setOnInsertFields['rawWebhookPayload.visitor.visitCount'] = 1;
    updateDoc.$inc = {
      'rawWebhookPayload.visitor.pageViews': 1,
    };
  } else {
    setOnInsertFields.visitCount = 1;
    setOnInsertFields['rawWebhookPayload.visitor.visitCount'] = 1;
    setOnInsertFields['rawWebhookPayload.visitor.pageViews'] = 1;
  }

  return ChatLogModel.findOneAndUpdate({ senderPsid: sessionId }, updateDoc, {
    upsert: true,
    returnDocument: 'after',
    sort: { updatedAt: -1 },
  });
}

/**
 * Whenever a visitor sends a message, marks all prior outbound messages as seen
 * and extracts + persists the visitor's real name if detected in the transcript.
 */
export async function syncVisitorReplySeenAndName(chatDoc: any, now: Date) {
  if (!chatDoc?._id) return;
  const setOps: Record<string, any> = {
    visitorLastSeenAt: now,
    'messages.$[outbound].seen': true,
    'messages.$[outbound].seenAt': now,
  };

  const currentVisitorName = chatDoc.rawWebhookPayload?.visitor?.name;
  const detectedName = extractAuthorNameFromMessages(chatDoc.messages || []);
  let nameParts: { first: string; last: string } | null = null;

  if (detectedName && !isPlaceholderName(detectedName) && isPlaceholderName(currentVisitorName)) {
    const parts = detectedName.trim().split(/\s+/);
    const first = parts[0] || detectedName.trim();
    const last = parts.slice(1).join(' ');
    setOps['rawWebhookPayload.visitor.name'] = detectedName.trim();
    setOps['rawWebhookPayload.visitor.firstName'] = first;
    setOps['rawWebhookPayload.visitor.lastName'] = last;
    nameParts = { first, last };
  }

  await ChatLogModel.updateOne(
    { _id: chatDoc._id },
    { $set: setOps },
    {
      arrayFilters: [
        {
          'outbound.role': { $in: ['agent', 'admin', 'assistant'] },
          'outbound.seen': { $ne: true },
          'outbound.deliverAt': { $not: { $gt: now } },
        },
      ],
    }
  );

  if (nameParts && chatDoc.leadId) {
    const linkedLeadId = (chatDoc.leadId?._id || chatDoc.leadId)?.toString();
    if (linkedLeadId) {
      const leadDoc: any = await LeadModel.findById(linkedLeadId).select('firstName').lean();
      if (leadDoc && isPlaceholderName(leadDoc.firstName)) {
        await LeadModel.updateOne(
          { _id: linkedLeadId },
          { $set: { firstName: nameParts.first, lastName: nameParts.last } }
        );
      }
    }
  }
}

/**
 * Clears visitor typing state and broadcasts a persisted incoming user message via SSE.
 */
export async function publishUserMessageSse(params: {
  sessionId: string;
  chatLogId: any;
  latestMessageText: string;
}) {
  visitorRealtimeBus.publish({
    type: 'VISITOR_TYPING',
    sessionId: params.sessionId,
    isTyping: false,
    timestamp: new Date().toISOString(),
  });
  const freshUserChat = params.chatLogId
    ? await ChatLogModel.findById(params.chatLogId).populate('leadId').lean()
    : null;
  if (freshUserChat) {
    visitorRealtimeBus.publish({
      type: 'CHAT_MESSAGE_ADDED',
      sessionId: params.sessionId,
      chatId: String(freshUserChat._id),
      isVisitorReply: true,
      latestRole: 'user',
      latestMessageText: params.latestMessageText,
      timestamp: new Date().toISOString(),
      isOnline: true,
      chat: JSON.parse(JSON.stringify(freshUserChat)),
      ...(freshUserChat.leadId && typeof freshUserChat.leadId === 'object'
        ? { lead: JSON.parse(JSON.stringify(freshUserChat.leadId)) }
        : {}),
    });
  }
}

