import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { brandFilter } from '@/lib/shared';
import type { BrandKey } from '@/lib/brands';
import {
  LIVE_SESSION_FILTER,
  shapeSessionsForList,
} from '@/app/new-live-chat/services/liveChatSessions.service';
import { isVisitorCurrentlyOnline } from '@/app/new-live-chat/components/types';
import { isSessionOnBrandSite } from '@/lib/brands/brandSite';

/**
 * Visitors on a brand's website right now, for the Live Visitors page.
 *
 * Stay pings are buffered in memory and flushed every ~15 s, so every online visitor's ChatLog was
 * written within the last minute; a 3-minute `updatedAt` window (indexed) is a safe, tiny scan.
 * The online rule is the same as everywhere else (`isVisitorCurrentlyOnline`, 35 s since last seen).
 * Heavy fields (visitor timeline, IP history, AI traces, attachments) are left out.
 */
const CANDIDATE_WINDOW_MS = 3 * 60 * 1000;
const MAX_CANDIDATES = 300;

const EXCLUDED_FIELDS = [
  'rawWebhookPayload.visitor.visitorTimeline',
  'rawWebhookPayload.visitor.ipHistory',
  'rawWebhookPayload.analysis',
  'stageTrace',
  'followUpEmailDraft',
  'pendingAiReply',
  'messages.attachments',
  'messages.reactions',
  'messages.options',
]
  .map((field) => `-${field}`)
  .join(' ');

export interface LiveVisitorsData {
  visitors: any[];
  serverNowMs: number;
}

export async function loadLiveVisitors(brand: BrandKey): Promise<LiveVisitorsData> {
  await connectDB();
  const nowMs = Date.now();
  // Built as a plain object: Mongoose's strict filter typing rejects the shared $or filter.
  const query: Record<string, unknown> = {
    $and: [LIVE_SESSION_FILTER, brandFilter(brand), { updatedAt: { $gte: new Date(nowMs - CANDIDATE_WINDOW_MS) } }],
  };
  const raw = await ChatLogModel.find(query)
    .select(EXCLUDED_FIELDS)
    .populate('leadId', 'firstName lastName phoneNumber email bookTopic')
    .sort({ updatedAt: -1 })
    .limit(MAX_CANDIDATES)
    .lean();

  const visitors = shapeSessionsForList(raw).filter(
    (chat) => isSessionOnBrandSite(chat, brand) && isVisitorCurrentlyOnline(chat, nowMs)
  );
  return { visitors: JSON.parse(JSON.stringify(visitors)), serverNowMs: nowMs };
}
