/**
 * Display helpers for the Live Chats inbox. Pure; reuses the hub's visitor rules so a visitor's
 * name and online state read the same everywhere.
 */
import {
  isRealPhone,
  isVisitorCurrentlyOnline,
  resolveVisitorDisplayName,
} from '@/app/new-live-chat/components/types';
import type { InboxChatSummary, InboxLeadSummary } from '@/services/leadChat/leadChatInbox.service';

export function chatVisitorName(chat: InboxChatSummary): string {
  return resolveVisitorDisplayName(chat, chat.lead || undefined);
}

export function isChatOnline(chat: InboxChatSummary, nowMs: number): boolean {
  return isVisitorCurrentlyOnline(chat, nowMs);
}

export function leadFullName(lead?: InboxLeadSummary | null): string {
  if (!lead) return '';
  return `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
}

export function leadPhone(lead?: InboxLeadSummary | null): string {
  return lead?.phoneNumber && isRealPhone(lead.phoneNumber) ? lead.phoneNumber : '';
}

/** True once the chat captured a lead with a real phone or email. */
export function hasCapturedLead(chat: InboxChatSummary): boolean {
  return Boolean(leadPhone(chat.lead) || chat.lead?.email);
}

/** "marketingandpublishingstudiollc.com/pricing" from a full URL. */
export function shortPageUrl(url?: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return url;
  }
}

export function timeAgo(iso: string | undefined, nowMs: number): string {
  if (!iso) return '';
  const seconds = Math.max(0, Math.round((nowMs - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function formatEst(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function includesQuery(values: Array<string | undefined>, query: string): boolean {
  return values.some((value) => value?.toLowerCase().includes(query));
}

export function chatMatches(chat: InboxChatSummary, query: string): boolean {
  if (!query) return true;
  return includesQuery(
    [chatVisitorName(chat), chat.lead?.phoneNumber, chat.lead?.email, chat.lastMessage?.content, chat.pageUrl],
    query
  );
}

export function leadMatches(lead: InboxLeadSummary, query: string): boolean {
  if (!query) return true;
  return includesQuery([leadFullName(lead), lead.phoneNumber, lead.email, lead.bookTopic], query);
}
