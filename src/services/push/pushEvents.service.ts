import { visitorRealtimeBus, type VisitorRealtimeEventPayload } from '@/lib/visitorRealtimeBus';
import { getBrand, toBrandKey, type BrandKey } from '@/lib/brands';
import { sendPushToBrand, type PushPayload } from './webPush.service';

/**
 * Turns live visitor events into Web Push alerts, so the team hears about a visitor or a chat
 * message even when the dashboard tab is hidden or the browser is closed.
 */
const VISITOR_ALERT_GAP_MS = 30 * 60 * 1000;
const MESSAGE_ALERT_GAP_MS = 5 * 1000;
const PREVIEW_MAX_CHARS = 140;

declare global {
  var __pushDispatcherStarted: boolean | undefined;
  var __pushLastAlertAt: Map<string, number> | undefined;
}

/** True when this alert key was already sent within `gapMs`; records the send otherwise. */
function isThrottled(key: string, gapMs: number): boolean {
  const lastAt = (globalThis.__pushLastAlertAt ||= new Map<string, number>());
  const now = Date.now();
  const previous = lastAt.get(key);
  if (previous && now - previous < gapMs) return true;
  lastAt.set(key, now);
  if (lastAt.size > 2000) lastAt.delete(lastAt.keys().next().value as string);
  return false;
}

function homePathFor(brand: BrandKey): string {
  return getBrand(brand).capabilities.leadChatInbox ? '/lead-chats' : '/new-live-chat';
}

function visitorLabel(event: VisitorRealtimeEventPayload): string {
  const name = event.lead?.fullName || event.chat?.leadId?.fullName || event.chat?.name || event.chat?.authorName;
  return typeof name === 'string' && name.trim() ? name.trim() : 'A visitor';
}

function hostOf(url?: string): string {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

function arrivalPayload(event: VisitorRealtimeEventPayload, brand: BrandKey): PushPayload | null {
  const isReturning = event.type === 'VISITOR_REVISIT';
  const visits = Number(event.visitCount) || 1;
  if (isReturning && visits <= 1) return null;
  if (isThrottled(`visit:${event.sessionId}`, VISITOR_ALERT_GAP_MS)) return null;

  const where = [event.city, event.country].filter(Boolean).join(', ');
  const site = hostOf(event.pageUrl);
  return {
    title: isReturning ? `Returning visitor (visit #${visits})` : 'New visitor on the website',
    body: [where, site].filter(Boolean).join(' • ') || 'Someone is browsing your site',
    url: homePathFor(brand),
    tag: `visitor_${event.sessionId}`,
  };
}

function messagePayload(event: VisitorRealtimeEventPayload, brand: BrandKey): PushPayload | null {
  if (!event.isVisitorReply && event.latestRole !== 'user') return null;
  if (isThrottled(`msg:${event.sessionId}`, MESSAGE_ALERT_GAP_MS)) return null;

  const preview = (event.latestMessageText || '').replace(/\s+/g, ' ').trim().slice(0, PREVIEW_MAX_CHARS);
  return {
    title: `${visitorLabel(event)} sent a message`,
    body: preview || 'New chat message',
    url: homePathFor(brand),
    tag: `chat_${event.sessionId}`,
    renotify: true,
  };
}

export function buildPushForEvent(event: VisitorRealtimeEventPayload): { brand: BrandKey; payload: PushPayload } | null {
  const brand = toBrandKey(event.chat?.brand);
  const payload =
    event.type === 'VISITOR_ARRIVED' || event.type === 'VISITOR_REVISIT'
      ? arrivalPayload(event, brand)
      : event.type === 'CHAT_MESSAGE_ADDED'
        ? messagePayload(event, brand)
        : null;
  return payload ? { brand, payload: { icon: getBrand(brand).company.logoUrl, ...payload } } : null;
}

/** Subscribes once per server process (safe to call again on hot reload). */
export function startPushDispatcher(): void {
  if (globalThis.__pushDispatcherStarted) return;
  globalThis.__pushDispatcherStarted = true;
  visitorRealtimeBus.subscribe((event) => {
    const alert = buildPushForEvent(event);
    if (alert) void sendPushToBrand(alert.brand, alert.payload);
  });
}
