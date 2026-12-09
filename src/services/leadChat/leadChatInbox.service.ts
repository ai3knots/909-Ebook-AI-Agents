import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { brandFilter, serializeDoc } from '@/lib/shared';
import { getBrand, type BrandKey } from '@/lib/brands';
import { LIVE_SESSION_FILTER } from '@/app/new-live-chat/services/liveChatSessions.service';
import { INBOX_WINDOW_DAYS } from '@/lib/leadChatInboxConfig';

/**
 * Data for the simple Live Chats inbox of lead-only brands (/lead-chats).
 * Summaries only: chat rows carry their last message, never the full transcript (that is loaded
 * on demand when a chat is opened), so the page stays small and fast.
 */
export { INBOX_WINDOW_DAYS };
const INBOX_LIMIT = 200;

export interface InboxLeadSummary {
  _id: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string;
  email?: string;
  bookTopic?: string;
  createdAt?: string;
}

export interface InboxChatSummary {
  _id: string;
  senderPsid: string;
  authorName?: string;
  pageUrl?: string;
  country?: string;
  city?: string;
  agentEnabled?: boolean;
  lastSeenAt?: string;
  updatedAt?: string;
  createdAt?: string;
  messageCount: number;
  lastMessage?: { role: string; content: string; timestamp?: string };
  rawWebhookPayload?: { visitor?: { name?: string; isOnline?: boolean; lastSeenAt?: string } };
  lead?: InboxLeadSummary | null;
}

export interface LeadChatInboxData {
  chats: InboxChatSummary[];
  leads: InboxLeadSummary[];
  serverNowMs: number;
}

const LEAD_FIELDS = 'firstName lastName phoneNumber email bookTopic createdAt';

function chatSummaryPipeline(brand: BrandKey, since: Date) {
  return [
    { $match: { $and: [LIVE_SESSION_FILTER, brandFilter(brand), { updatedAt: { $gte: since } }] } },
    { $sort: { updatedAt: -1 as const } },
    { $limit: INBOX_LIMIT },
    {
      $project: {
        senderPsid: 1,
        authorName: 1,
        pageUrl: 1,
        country: 1,
        city: 1,
        agentEnabled: 1,
        lastSeenAt: 1,
        updatedAt: 1,
        createdAt: 1,
        leadId: 1,
        'rawWebhookPayload.visitor.name': 1,
        'rawWebhookPayload.visitor.isOnline': 1,
        'rawWebhookPayload.visitor.lastSeenAt': 1,
        messageCount: { $size: { $ifNull: ['$messages', []] } },
        lastMessage: { $arrayElemAt: [{ $ifNull: ['$messages', []] }, -1] },
      },
    },
  ];
}

async function loadInboxChats(brand: BrandKey, since: Date) {
  const rows = await ChatLogModel.aggregate(chatSummaryPipeline(brand, since));
  const leadIds = rows.map((row) => row.leadId).filter(Boolean);
  const leads = leadIds.length
    ? await LeadModel.find({ _id: { $in: leadIds } }).select(LEAD_FIELDS).lean()
    : [];
  const leadById = new Map(leads.map((lead) => [String(lead._id), lead]));
  return rows.map((row) => {
    const { leadId, lastMessage, ...rest } = row;
    return serializeDoc({
      ...rest,
      lastMessage: lastMessage
        ? { role: lastMessage.role, content: lastMessage.content, timestamp: lastMessage.timestamp }
        : undefined,
      lead: leadId ? leadById.get(String(leadId)) || null : null,
    }) as InboxChatSummary;
  });
}

async function loadInboxLeads(brand: BrandKey, since: Date) {
  const leads = await LeadModel.find({
    ...brandFilter(brand),
    leadSource: getBrand(brand).chat.leadSource,
    createdAt: { $gte: since },
  })
    .sort({ createdAt: -1 })
    .limit(INBOX_LIMIT)
    .select(LEAD_FIELDS)
    .lean();
  return leads.map((lead) => serializeDoc(lead) as InboxLeadSummary);
}

export async function loadLeadChatInbox(brand: BrandKey): Promise<LeadChatInboxData> {
  await connectDB();
  const since = new Date(Date.now() - INBOX_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [chats, leads] = await Promise.all([loadInboxChats(brand, since), loadInboxLeads(brand, since)]);
  return { chats, leads, serverNowMs: Date.now() };
}
