/**
 * Display rules for the Live Visitors page. Reuses the dashboard's visitor helpers so names, online
 * state, stay time and traffic source match the other pages.
 */
import {
  getLiveWidgetState,
  getVisitorStayDurationSeconds,
  getVisitorTrafficDetails,
  getVisitorVisitCount,
  hasVisitorChatted,
  isRealPhone,
  resolveVisitorDisplayName,
  formatStayDuration,
} from '@/app/new-live-chat/components/types';

const NEW_VISITOR_WINDOW_MS = 5 * 60 * 1000;

export type VisitorStatus = 'lead' | 'chatting' | 'widget_open' | 'browsing';

export const STATUS_LABEL: Record<VisitorStatus, string> = {
  lead: 'Lead captured',
  chatting: 'Chatting',
  widget_open: 'Chat window open',
  browsing: 'Browsing',
};

function linkedLead(visitor: any) {
  return visitor?.leadId && typeof visitor.leadId === 'object' ? visitor.leadId : null;
}

export function visitorName(visitor: any): string {
  return resolveVisitorDisplayName(visitor, linkedLead(visitor) || undefined);
}

export function visitorStatus(visitor: any, nowMs: number): VisitorStatus {
  const lead = linkedLead(visitor);
  if (lead && (isRealPhone(lead.phoneNumber) || lead.email)) return 'lead';
  if (hasVisitorChatted(visitor)) return 'chatting';
  if (getLiveWidgetState(visitor, nowMs).state === 'open') return 'widget_open';
  return 'browsing';
}

export function visitorLeadLine(visitor: any): string {
  const lead = linkedLead(visitor);
  if (!lead) return '';
  const phone = isRealPhone(lead.phoneNumber) ? lead.phoneNumber : '';
  return [phone, lead.email].filter(Boolean).join(' • ');
}

/** First visit that started within the last few minutes. */
export function isNewVisitor(visitor: any, nowMs: number): boolean {
  if (getVisitorVisitCount(visitor) > 1) return false;
  const started = visitor?.rawWebhookPayload?.visitor?.firstVisitedAt || visitor?.createdAt;
  return Boolean(started) && nowMs - new Date(started).getTime() <= NEW_VISITOR_WINDOW_MS;
}

export function visitorSource(visitor: any): string {
  const traffic = getVisitorTrafficDetails(visitor);
  if (traffic.isGoogleAds) return traffic.utmCampaign ? `Google Ads • ${traffic.utmCampaign}` : 'Google Ads';
  if (traffic.utmSource) return traffic.utmSource;
  const referrer = visitor?.referrer || visitor?.rawWebhookPayload?.visitor?.referrer;
  if (referrer) {
    try {
      return new URL(referrer).hostname.replace(/^www\./, '');
    } catch {
      return referrer;
    }
  }
  return 'Direct';
}

export function visitorDevice(visitor: any): string {
  return getVisitorTrafficDetails(visitor).deviceType;
}

export function visitorTimeOnSite(visitor: any, nowMs: number): string {
  return formatStayDuration(getVisitorStayDurationSeconds(visitor, nowMs));
}

export function visitorPages(visitor: any): number {
  return Number(visitor?.rawWebhookPayload?.visitor?.pageViews || 1);
}

export function visitorPage(visitor: any): { url: string; label: string } {
  const url = visitor?.pageUrl || visitor?.rawWebhookPayload?.visitor?.pageUrl || '';
  const title = visitor?.pageTitle || visitor?.rawWebhookPayload?.visitor?.pageTitle || '';
  let path = url;
  try {
    path = new URL(url).pathname || '/';
  } catch {
    // keep raw value
  }
  return { url, label: title || path || 'Unknown page' };
}
