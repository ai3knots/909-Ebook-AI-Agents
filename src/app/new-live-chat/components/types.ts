import { getCountryFlagEmoji } from '@/lib/geoIp';
import { extractAuthorNameFromMessages, isPlaceholderName } from '@/lib/authorName';

/**
 * Resolves the visitor/author's real display name in priority order:
 * Linked Lead (if non-placeholder) -> visitor.name -> analysis.authorName -> transcript extraction -> "Visitor xxxxx".
 */
export function resolveVisitorDisplayName(chat: any, leadObj?: any): string {
  const effectiveLead =
    leadObj || (chat?.leadId && typeof chat.leadId === 'object' ? chat.leadId : null);

  if (effectiveLead) {
    const leadFull = `${effectiveLead.firstName || ''} ${effectiveLead.lastName || ''}`.trim();
    if (leadFull && !isPlaceholderName(leadFull)) {
      return leadFull;
    }
  }

  const visitorName = (
    chat?.rawWebhookPayload?.visitor?.name ||
    chat?.rawWebhookPayload?.visitor?.fullName ||
    chat?.authorName ||
    ''
  ).trim();
  if (visitorName && !isPlaceholderName(visitorName)) {
    return visitorName;
  }

  const analysisName = (chat?.rawWebhookPayload?.analysis?.authorName || '').trim();
  if (analysisName && !isPlaceholderName(analysisName)) {
    return analysisName;
  }

  const transcriptName = extractAuthorNameFromMessages(chat?.messages || []);
  if (transcriptName && !isPlaceholderName(transcriptName)) {
    return transcriptName;
  }

  const sid = chat?.senderPsid ? String(chat.senderPsid) : '';
  return sid ? `Visitor ${sid.slice(-5)}` : 'Live Chat Author';
}

export type MainTabType = 'chats' | 'calls' | 'scheduled' | 'leads';
export type ChatFilterType = 'all' | 'lead_captured' | 'call_triggered' | 'takeover' | 'discovery';
export type DiscoverySubFilterType = 'all_visitors' | 'visited_only' | 'chatted_no_lead' | 'google_ads';
export type DateRangePresetType = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';
export type CallFilterType = 'all' | 'recorded' | 'scheduled' | 'failed';
export type ScheduledFilterType = 'all' | 'under1h' | 'today' | 'retries' | 'inngest';
export type LeadFilterType = 'all' | 'with_phone' | 'email_only' | 'scheduled' | 'called';

export interface UnifiedCallRow {
  rowKey: string; // "call_<id>" or "sched_<leadId>"
  kind: 'call_log' | 'scheduled';
  callLog?: any;
  lead?: any;
  leadId: string;
  authorName: string;
  phone: string;
  email: string;
  status: string;
  outcome: string;
  durationSecs: number;
  summary: string;
  conversationId: string;
  scheduledTime: string;
  attempts: number;
  timestamp: string;
}

export interface ScheduledCallRow {
  rowKey: string;
  lead: any;
  leadId: string;
  authorName: string;
  phone: string;
  email: string;
  city?: string;
  country?: string;
  countryCode?: string;
  ip?: string;
  bookTopic?: string;
  writingStage?: string;
  rawScheduledStr: string;
  targetDate: Date | null;
  pktFull: string;
  pktTime: string;
  pktDate: string;
  usTimeStr: string;
  clientTime?: string | null;
  clientTzAbbrev?: string;
  originalAsk: string;
  status: string;
  callType: string;
  scheduleToken?: string;
  attempts: number;
  context?: string;
  updatedAt: string;
  createdAt: string;
  linkedChat?: any;
}

export type DrawerViewType = 'chat' | 'visitor_info' | 'calls' | 'combined';

export interface UnifiedDrawerTarget {
  leadId?: string;
  chatId?: string;
  initialView?: DrawerViewType;
}

export interface ResolvedDrawerData {
  leadId: string;
  lead: any;
  primaryChat: any;
  chats: any[];
  calls: any[];
  displayName: string;
}

export interface VisitorStats {
  totalVisitors: number;
  engagedChats: number;
  visitedOnly: number;
  googleAdsVisitors: number;
  leadsCapturedCount: number;
  visitorToChatRatio: number;
  chatToLeadRatio: number;
}

export interface DeleteModalState {
  open: boolean;
  mode: 'chats' | 'calls' | 'scheduled' | 'leads';
  ids: string[];
  cascade: boolean;
}

let serverClockAnchor: { serverMs: number; perfMs: number } | null = null;

/**
 * Anchors browser-side elapsed calculations to the server's authoritative UTC timestamp,
 * advancing strictly via monotonic performance.now() so a skewed client PC clock never affects UI timings.
 */
export function syncAuthoritativeServerTime(serverMs?: number | string | null): void {
  const parsed = typeof serverMs === 'string' ? new Date(serverMs).getTime() : Number(serverMs);
  if (!Number.isFinite(parsed) || parsed <= 0) return;
  const perfNow =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0;
  serverClockAnchor = { serverMs: parsed, perfMs: perfNow };
}

/**
 * Returns the current UTC epoch ms anchored to the server clock (falls back to Date.now() if unsynced).
 */
export function getAuthoritativeNowMs(): number {
  if (serverClockAnchor) {
    const perfNow =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0;
    return Math.round(serverClockAnchor.serverMs + Math.max(0, perfNow - serverClockAnchor.perfMs));
  }
  return Date.now();
}

export function formatRelativeDate(dateString: string | Date | undefined, nowMs?: number) {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'N/A';
  const currentMs =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : getAuthoritativeNowMs();
  const diffInMs = currentMs - date.getTime();
  const diffInMins = Math.floor(diffInMs / 60000);

  if (diffInMins < 1) return 'Just now';
  if (diffInMins < 60) return `${diffInMins}m ago`;
  const diffInHours = Math.floor(diffInMins / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;

  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatVisitorDateTime(
  dateString: string | Date | undefined,
  nowMs?: number
): {
  dateStr: string;
  timePkt: string;
  timeEst: string;
  relative: string;
  isoDateKeyPkt: string;
} {
  if (!dateString) {
    return {
      dateStr: 'N/A',
      timePkt: '',
      timeEst: '',
      relative: 'N/A',
      isoDateKeyPkt: '',
    };
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return {
      dateStr: 'N/A',
      timePkt: '',
      timeEst: '',
      relative: 'N/A',
      isoDateKeyPkt: '',
    };
  }

  let dateStr = '';
  let timeEst = '';
  let isoDateKeyEst = '';

  try {
    dateStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);

    timeEst =
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(date) + ' EST';

    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value || '';
    const m = parts.find((p) => p.type === 'month')?.value || '';
    const d = parts.find((p) => p.type === 'day')?.value || '';
    isoDateKeyEst = `${y}-${m}-${d}`;
  } catch {
    dateStr = date.toISOString().slice(0, 10);
    timeEst = date.toISOString().slice(11, 19) + ' UTC';
  }

  return {
    dateStr,
    timePkt: timeEst,
    timeEst,
    relative: formatRelativeDate(date, nowMs),
    isoDateKeyPkt: isoDateKeyEst,
  };
}

export function formatDuration(secs?: number) {
  if (!secs || secs <= 0) return '0:00';
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function getLeadIdStr(leadOrId: any): string {
  if (!leadOrId) return '';
  if (typeof leadOrId === 'string') return leadOrId;
  return (leadOrId._id || leadOrId.id || '').toString();
}

export function isRealPhone(phone?: string): boolean {
  if (!phone) return false;
  const trimmed = phone.trim();
  if (
    trimmed.startsWith('pending_') ||
    trimmed.startsWith('unknown') ||
    trimmed.startsWith('Not Provided')
  ) {
    return false;
  }
  return /\d{7,}/.test(trimmed);
}

export const DEFAULT_LIVE_STATS_DOMAIN = 'marketingandpublishingstudiollc.com';

export type CountryBucketType = 'all' | 'USA' | 'Pakistan' | 'Other';

/**
 * Extracts and normalizes the website domain (hostname without 'www.') from a ChatLog record.
 */
export function getVisitorDomain(chat: any): string {
  const rawUrl =
    chat?.pageUrl ||
    chat?.rawWebhookPayload?.visitor?.pageUrl ||
    chat?.referrer ||
    chat?.rawWebhookPayload?.visitor?.referrer ||
    '';

  if (!rawUrl || typeof rawUrl !== 'string') {
    return 'Direct / Embedded';
  }

  try {
    const withProtocol = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const parsed = new URL(withProtocol);
    const host = (parsed.hostname || '').toLowerCase().replace(/^www\./, '');
    if (!host || host === 'example.com') return 'Direct / Embedded';
    return host;
  } catch {
    return 'Direct / Embedded';
  }
}

/**
 * Returns the normalized country name for a ChatLog record ('Unknown' when missing).
 */
export function getVisitorCountryName(chat: any): string {
  const raw =
    (chat?.country || chat?.rawWebhookPayload?.visitor?.country || '').trim();
  return raw || 'Unknown';
}

/**
 * Maps any ChatLog visitor into one of the 3 country buckets: 'USA' | 'Pakistan' | 'Other'.
 */
export function getVisitorCountryBucket(chat: any): 'USA' | 'Pakistan' | 'Other' {
  const rawCountry = (
    chat?.country ||
    chat?.rawWebhookPayload?.visitor?.country ||
    ''
  )
    .trim()
    .toLowerCase();
  const rawCode = (
    chat?.countryCode ||
    chat?.rawWebhookPayload?.visitor?.countryCode ||
    ''
  )
    .trim()
    .toUpperCase();

  if (
    rawCode === 'US' ||
    rawCountry === 'united states' ||
    rawCountry === 'usa' ||
    rawCountry === 'us' ||
    rawCountry === 'united states of america'
  ) {
    return 'USA';
  }

  if (
    rawCode === 'PK' ||
    rawCountry === 'pakistan' ||
    rawCountry === 'pk'
  ) {
    return 'Pakistan';
  }

  return 'Other';
}

/**
 * Returns the number of visits on this calendar day for a visitor session (minimum 1).
 */
export function getVisitorVisitCount(chat: any): number {
  const count =
    Number(
      chat?.visitCount ||
        chat?.rawWebhookPayload?.visitor?.visitCount ||
        chat?.rawWebhookPayload?.visitor?.pageViews ||
        1
    ) || 1;
  return Math.max(1, count);
}

/**
 * Checks if a visitor is actively online on the website right now (not exited and active within last 35s).
 */
export function isVisitorCurrentlyOnline(
  chat: any,
  nowMs: number = getAuthoritativeNowMs()
): boolean {
  const v = chat?.rawWebhookPayload?.visitor;
  if (v?.isOnline === false) return false;
  const lastRaw = chat?.lastSeenAt || v?.lastSeenAt || chat?.updatedAt;
  if (!lastRaw) return false;
  const lastMs = new Date(lastRaw).getTime();
  if (Number.isNaN(lastMs)) return false;
  return nowMs - lastMs <= 35000;
}

/**
 * Returns the visitor's stay duration in seconds.
 * When the visitor is currently online, ticks locally in the admin's browser (zero server polling)
 * until the visitor's exit/tab-hide beacon locks in the final duration.
 */
export function getVisitorStayDurationSeconds(
  chat: any,
  nowMs: number = getAuthoritativeNowMs()
): number {
  const explicit = Number(
    chat?.stayDurationSeconds ||
      chat?.rawWebhookPayload?.visitor?.stayDurationSeconds ||
      0
  );

  const v = chat?.rawWebhookPayload?.visitor;
  if (nowMs && isVisitorCurrentlyOnline(chat, nowMs)) {
    const lastRaw = chat?.lastSeenAt || v?.lastSeenAt || chat?.updatedAt;
    if (lastRaw) {
      const lastMs = new Date(lastRaw).getTime();
      if (!Number.isNaN(lastMs)) {
        const elapsedSinceCheckpoint = Math.max(
          0,
          Math.round((nowMs - lastMs) / 1000)
        );
        // Tick live strictly while actively online within the 35s heartbeat window
        const cappedLiveDelta = Math.min(35, elapsedSinceCheckpoint);
        return Math.max(1, Math.round(explicit) + cappedLiveDelta);
      }
    }
  }

  if (explicit > 0) return Math.round(explicit);

  // Fallback for historical sessions before stay_ping: estimate from firstVisitedAt / createdAt to lastSeenAt / updatedAt
  const startRaw =
    chat?.rawWebhookPayload?.visitor?.firstVisitedAt || chat?.createdAt;
  const endRaw =
    chat?.lastSeenAt ||
    chat?.rawWebhookPayload?.visitor?.lastSeenAt ||
    chat?.updatedAt;

  if (startRaw && endRaw) {
    const diffSec = Math.round(
      (new Date(endRaw).getTime() - new Date(startRaw).getTime()) / 1000
    );
    if (diffSec > 0 && diffSec <= 7200) {
      return diffSec;
    }
  }
  return 1;
}

/**
 * Formats a stay duration in seconds into a compact human-readable label (e.g., "1s", "42s", "2m 15s").
 */
export function formatStayDuration(seconds: number): string {
  const s = Math.max(1, Math.round(seconds || 1));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSecs = s % 60;
  if (mins < 60) {
    return remSecs > 0 ? `${mins}m ${remSecs}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

/**
 * Determine whether a ChatLog record has actual visitor chat engagement (>= 1 user reply)
 * vs. a website visitor who only received automated proactive messages without replying.
 */
export function hasVisitorChatted(chat: any): boolean {
  if (!Array.isArray(chat?.messages) || chat.messages.length === 0) return false;
  return chat.messages.some(
    (m: any) => m?.role === 'user' || m?.sender === 'user'
  );
}

export interface VisitorTelemetrySummary {
  outcome: 'chatted' | 'opened_widget' | 'bounced_reader' | 'bounced_instant' | 'active';
  label: string;
  exitLabel: string;
  tone: 'emerald' | 'amber' | 'indigo' | 'rose' | 'slate';
  hasInteracted: boolean;
  timeline: Array<{
    event: string;
    timestamp: string;
    staySeconds?: number;
    pageUrl?: string;
    exitReason?: string;
    ip?: string;
  }>;
  ipHistory: Array<{ ip: string; country?: string; city?: string }>;
}

/**
 * Classifies visitor bounce vs engagement with forensic exit proof for CRM visibility.
 */
export function getVisitorTelemetrySummary(
  chat: any,
  nowMs: number = getAuthoritativeNowMs()
): VisitorTelemetrySummary {
  const v = chat?.rawWebhookPayload?.visitor || {};
  const staySecs = getVisitorStayDurationSeconds(chat, nowMs);
  const chatted = hasVisitorChatted(chat);
  const isOnline = isVisitorCurrentlyOnline(chat, nowMs);
  const hasInteracted = Boolean(v.hasInteracted || chatted);
  const widgetOpened = Boolean(v.widgetOpened && !v.autoOpened);
  const timeline = Array.isArray(v.visitorTimeline) ? v.visitorTimeline : [];
  const ipHistory = Array.isArray(v.ipHistory) ? v.ipHistory : [];

  const rawExit = v.exitReason || '';
  let exitLabel = isOnline
    ? 'Active Tab'
    : rawExit === 'pagehide' || rawExit === 'beforeunload' || rawExit === 'unload'
      ? 'Closed Tab'
      : rawExit === 'tab_hidden'
        ? 'Tab Hidden'
        : 'Timed Out';

  if (chatted) {
    return {
      outcome: 'chatted',
      label: 'Chatted',
      exitLabel,
      tone: 'emerald',
      hasInteracted: true,
      timeline,
      ipHistory,
    };
  }
  if (isOnline) {
    return {
      outcome: 'active',
      label: hasInteracted ? 'Reading (Interacted)' : 'Browsing Live',
      exitLabel,
      tone: 'indigo',
      hasInteracted,
      timeline,
      ipHistory,
    };
  }
  if (widgetOpened) {
    return {
      outcome: 'opened_widget',
      label: 'Opened Widget (No Msg)',
      exitLabel,
      tone: 'amber',
      hasInteracted,
      timeline,
      ipHistory,
    };
  }
  const explicitOutcome = v.engagementOutcome;
  if (explicitOutcome === 'bounced_instant' || (staySecs < 10 && !hasInteracted)) {
    return {
      outcome: 'bounced_instant',
      label: `Bounced (${formatStayDuration(staySecs)})`,
      exitLabel,
      tone: 'rose',
      hasInteracted,
      timeline,
      ipHistory,
    };
  }
  return {
    outcome: 'bounced_reader',
    label: `Read ${formatStayDuration(staySecs)} (No Chat)`,
    exitLabel,
    tone: 'slate',
    hasInteracted,
    timeline,
    ipHistory,
  };
}

/**
 * Extract UTM / Google Ads campaign details from a ChatLog record or its pageUrl.
 */
export function getVisitorTrafficDetails(chat: any): {
  isGoogleAds: boolean;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmTerm: string;
  gclid: string;
  deviceType: string;
  widgetOpened: boolean;
  widgetIsOpen: boolean;
  widgetState: 'open' | 'minimized';
} {
  const v = chat?.rawWebhookPayload?.visitor || {};
  let utmSource = v.utmSource || '';
  let utmMedium = v.utmMedium || '';
  let utmCampaign = v.utmCampaign || '';
  let utmTerm = v.utmTerm || '';
  let gclid = v.gclid || '';
  const pUrl = chat?.pageUrl || v.pageUrl || '';

  if (pUrl && (!utmSource && !gclid && !utmCampaign)) {
    try {
      const parsed = new URL(pUrl, 'https://example.com');
      utmSource = parsed.searchParams.get('utm_source') || parsed.searchParams.get('utm_Source') || '';
      utmMedium = parsed.searchParams.get('utm_medium') || '';
      utmCampaign = parsed.searchParams.get('utm_campaign') || '';
      utmTerm = parsed.searchParams.get('utm_term') || '';
      gclid = parsed.searchParams.get('gclid') || '';
    } catch {
      // ignore malformed URL
    }
  }

  const isGoogleAds = Boolean(
    v.isGoogleAds ||
      gclid ||
      /google|adwords|ppc|cpc/i.test(`${utmSource} ${utmMedium}`) ||
      /utm_|gclid=/i.test(pUrl)
  );

  return {
    isGoogleAds,
    utmSource,
    utmMedium,
    utmCampaign,
    utmTerm,
    gclid,
    deviceType: v.deviceType || 'Desktop',
    widgetOpened: Boolean(v.widgetOpened || hasVisitorChatted(chat)),
    widgetIsOpen: v.widgetIsOpen === true || v.widgetState === 'open',
    widgetState: (v.widgetState as 'open' | 'minimized' | undefined) ||
      (v.widgetIsOpen === true ? 'open' : 'minimized'),
  };
}

export interface LiveWidgetStatusInfo {
  state: 'open' | 'minimized' | 'offline';
  label: string;
  badgeClass: string;
  everOpened: boolean;
}

/**
 * Returns live real-time widget state ('open' | 'minimized' | 'offline') for CRM display & remote open control.
 */
export function getLiveWidgetState(
  chat: any,
  nowMs: number = getAuthoritativeNowMs()
): LiveWidgetStatusInfo {
  const v = chat?.rawWebhookPayload?.visitor || {};
  const isOnline = isVisitorCurrentlyOnline(chat, nowMs);
  const everOpened = Boolean(v.widgetOpened || hasVisitorChatted(chat));
  const isExplicitlyOpen = v.widgetIsOpen === true || v.widgetState === 'open';
  const isExplicitlyMinimized = v.widgetIsOpen === false || v.widgetState === 'minimized';

  if (!isOnline) {
    return {
      state: 'offline',
      label: everOpened ? 'Widget Closed (Offline)' : 'Offline',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      everOpened,
    };
  }

  if (isExplicitlyOpen && !isExplicitlyMinimized) {
    return {
      state: 'open',
      label: 'Widget Open • Live',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      everOpened: true,
    };
  }

  if (isExplicitlyMinimized || everOpened) {
    return {
      state: 'minimized',
      label: everOpened ? 'Widget Minimized' : 'Widget Minimized',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      everOpened,
    };
  }

  return {
    state: 'minimized',
    label: 'Widget Minimized',
    badgeClass: 'bg-slate-50 text-slate-700 border-slate-300',
    everOpened: false,
  };
}

export function getLiveCountdown(targetDate: Date | null, now: number) {
  if (!targetDate || isNaN(targetDate.getTime())) {
    return {
      text: 'Pending Time',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      isUrgent: false,
      isDue: false,
      isOverdue: false,
    };
  }

  const diffMs = targetDate.getTime() - now;

  // Due right now (-2 mins to +10 secs)
  if (diffMs <= 10000 && diffMs >= -120000) {
    return {
      text: '⚡ Due Now / Dialing',
      badgeClass:
        'bg-emerald-500 text-white font-black animate-pulse border-emerald-600 shadow-sm shadow-emerald-500/30',
      isUrgent: true,
      isDue: true,
      isOverdue: false,
    };
  }

  // Overdue
  if (diffMs < -120000) {
    const overdueTotalSec = Math.floor(-diffMs / 1000);
    const m = Math.floor(overdueTotalSec / 60);
    const h = Math.floor(m / 60);
    const overdueText = h > 0 ? `${h}h ${m % 60}m overdue` : `${m}m overdue`;
    return {
      text: `⚠️ ${overdueText}`,
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-300 font-bold',
      isUrgent: true,
      isDue: false,
      isOverdue: true,
    };
  }

  // Future
  const totalSec = Math.floor(diffMs / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  let countdownText = '';
  if (d > 0) {
    countdownText = `${d}d ${h}h ${m}m left`;
  } else if (h > 0) {
    countdownText = `${h}h ${m}m ${s}s left`;
  } else {
    countdownText = `${m}m ${s.toString().padStart(2, '0')}s left`;
  }

  if (diffMs <= 5 * 60 * 1000) {
    return {
      text: `⏳ ${countdownText}`,
      badgeClass:
        'bg-amber-500 text-white font-black animate-pulse border-amber-600 shadow-sm shadow-amber-500/25',
      isUrgent: true,
      isDue: false,
      isOverdue: false,
    };
  }

  if (diffMs <= 60 * 60 * 1000) {
    return {
      text: `⏳ ${countdownText}`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300 font-extrabold',
      isUrgent: false,
      isDue: false,
      isOverdue: false,
    };
  }

  return {
    text: `⏳ ${countdownText}`,
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200 font-bold',
    isUrgent: false,
    isDue: false,
    isOverdue: false,
  };
}

export { getCountryFlagEmoji };

