import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { sanitizeChatLogs } from '@/lib/serialize';
import { brandFilter, escapeRegex, normalizePhoneDigits, serializeDoc } from '@/lib/shared';
import type { BrandKey } from '@/lib/brands';

export interface LeadFilterParams {
  search?: string;
  channel?: string;
  status?: string;
  standing?: string;
  datePreset?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
  /** Brand workspace; set by the server action from the session, never by the client. */
  brand?: BrandKey;
}

const ALLOWED_PAGE_SIZES = [10, 20, 50, 100];

/* -------------------------------------------------------------------------- */
/* Query Clause Builders (Pure & Modular)                                     */
/* -------------------------------------------------------------------------- */

function buildSearchClause(rawSearch?: string): Record<string, any> | null {
  const search = (rawSearch || '').trim();
  if (!search) return null;

  const regex = new RegExp(escapeRegex(search), 'i');
  const tokens = search.split(/\s+/).filter(Boolean);

  const searchOr: Record<string, any>[] = [
    { firstName: regex },
    { lastName: regex },
    { phoneNumber: regex },
    { email: regex },
    { bookTopic: regex },
    { context: regex },
    { socialUsername: regex },
    { batchName: regex },
  ];

  // Support full-name search like "Bill Nelson"
  if (tokens.length >= 2) {
    const firstToken = new RegExp(escapeRegex(tokens[0]), 'i');
    const lastToken = new RegExp(escapeRegex(tokens.slice(1).join(' ')), 'i');
    searchOr.push({ $and: [{ firstName: firstToken }, { lastName: lastToken }] });
  }

  return { $or: searchOr };
}

function buildChannelClause(rawChannel?: string): Record<string, any> | null {
  const channel = (rawChannel || 'all').toLowerCase();
  if (!channel || channel === 'all') return null;

  switch (channel) {
    case 'human_ppc':
    case 'bot_ppc':
      return { ppcOrigin: channel };
    case 'instagram':
      return { $or: [{ source: /instagram/i }, { leadSource: /instagram/i }] };
    case 'messenger':
      return { $or: [{ source: /messenger|facebook/i }, { leadSource: /messenger|facebook/i }] };
    case 'signup_form':
      return { $or: [{ leadSource: 'signup_form' }, { source: /website\s*sign\s*up|signup/i }] };
    case 'live_chat':
      return {
        $and: [
          {
            $or: [
              { source: /live\s*chat|website\s*chat|web_chat/i },
              { leadSource: /live\s*chat|website\s*chat|ppc/i },
            ],
          },
          { leadSource: { $ne: 'signup_form' } },
        ],
      };
    case 'inbound':
      return { $or: [{ source: /inbound/i }, { leadSource: /inbound/i }] };
    case 'batch':
      return {
        $or: [
          { batchName: { $exists: true, $nin: ['', null] } },
          { source: /excel|csv|batch|import/i },
        ],
      };
    case 'manual':
      return {
        $and: [
          { $or: [{ batchName: { $exists: false } }, { batchName: '' }, { batchName: null }] },
          {
            $or: [
              { source: { $exists: false } },
              { source: null },
              { source: '' },
              { source: /^manual$/i },
            ],
          },
          { leadSource: { $ne: 'signup_form' } },
        ],
      };
    default:
      return null;
  }
}

function buildStatusClause(rawStatus?: string): Record<string, any> | null {
  const status = (rawStatus || 'all').toLowerCase();
  if (!status || status === 'all') return null;

  if (status === 'scheduled') {
    return {
      $or: [
        { callStatus: 'scheduled' },
        { followUpStatus: { $in: ['callback_requested', 'auto_retry_scheduled'] } },
      ],
    };
  }
  if (status === 'in_progress') {
    return { callStatus: { $in: ['initiating', 'in_progress', 'ringing', 'initiated'] } };
  }
  if (status === 'not_interested') {
    return { $or: [{ status: 'not_interested' }, { lastCallOutcome: 'not_interested' }] };
  }
  return { callStatus: status };
}

function buildStandingClause(rawStanding?: string): Record<string, any> | null {
  const standing = (rawStanding || 'all').toLowerCase();
  if (!standing || standing === 'all') return null;

  if (standing === 'open') {
    return {
      $or: [
        { leadStanding: 'open' },
        { leadStanding: { $exists: false } },
        { leadStanding: null },
      ],
    };
  }
  if (standing === 'closed' || standing === 'dead') {
    return { leadStanding: standing };
  }
  return null;
}

function buildDateRangeClause(
  rawPreset?: string,
  dateFrom?: string,
  dateTo?: string
): Record<string, any> | null {
  const datePreset = (rawPreset || 'all').toLowerCase();
  const now = new Date();
  let startDate: Date | null = null;
  let endDate: Date | null = null;

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (datePreset === 'today') {
    startDate = startOfDay(now);
    endDate = endOfDay(now);
  } else if (datePreset === 'yesterday') {
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    startDate = startOfDay(y);
    endDate = endOfDay(y);
  } else if (datePreset === '7d') {
    startDate = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    endDate = endOfDay(now);
  } else if (datePreset === '30d') {
    startDate = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
    endDate = endOfDay(now);
  } else if (datePreset === 'custom' || dateFrom || dateTo) {
    if (dateFrom) {
      const parsedFrom = new Date(`${dateFrom}T00:00:00.000`);
      if (!Number.isNaN(parsedFrom.getTime())) startDate = parsedFrom;
    }
    if (dateTo) {
      const parsedTo = new Date(`${dateTo}T23:59:59.999`);
      if (!Number.isNaN(parsedTo.getTime())) endDate = parsedTo;
    }
  }

  if (!startDate && !endDate) return null;

  const createdAtFilter: Record<string, Date> = {};
  if (startDate) createdAtFilter.$gte = startDate;
  if (endDate) createdAtFilter.$lte = endDate;
  return { createdAt: createdAtFilter };
}

/* -------------------------------------------------------------------------- */
/* Public Query Service API                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Fetches dashboard KPI counters and the 5 most recent leads in parallel.
 */
export async function fetchDashboardStats() {
  await connectDB();

  const [totalLeads, completedCalls, inProgressCalls, pendingCalls, recentLeads] =
    await Promise.all([
      Lead.countDocuments(),
      Lead.countDocuments({ callStatus: { $in: ['completed', 'failed'] } }),
      Lead.countDocuments({ callStatus: { $in: ['initiating', 'in_progress', 'ringing'] } }),
      Lead.countDocuments({ callStatus: 'pending' }),
      Lead.find().sort({ createdAt: -1 }).limit(5).lean(),
    ]);

  return {
    stats: {
      totalLeads,
      completedCalls,
      inProgressCalls,
      pendingCalls,
    },
    recentLeads: serializeDoc(recentLeads),
  };
}

/**
 * Fetches all leads sorted newest-first.
 */
export async function fetchAllLeads() {
  await connectDB();
  const leads = await Lead.find().sort({ createdAt: -1 }).lean();
  return serializeDoc(leads);
}

/**
 * Fetches paginated & filtered leads for the Leads Directory with parallel count + page query.
 */
export async function fetchFilteredLeads(params: LeadFilterParams = {}) {
  await connectDB();

  const requestedPage = Math.max(1, Math.floor(Number(params.page) || 1));
  const rawPageSize = Math.floor(Number(params.pageSize) || 20);
  const pageSize = ALLOWED_PAGE_SIZES.includes(rawPageSize) ? rawPageSize : 20;

  const andClauses = [
    params.brand ? brandFilter(params.brand) : null,
    buildSearchClause(params.search),
    buildChannelClause(params.channel),
    buildStatusClause(params.status),
    buildStandingClause(params.standing),
    buildDateRangeClause(params.datePreset, params.dateFrom, params.dateTo),
  ].filter(Boolean) as Record<string, any>[];

  const query = andClauses.length > 0 ? { $and: andClauses } : {};
  const requestedSkip = (requestedPage - 1) * pageSize;

  // Execute count + requested page query in parallel (halves DB round-trip latency)
  const [totalCount, initialLeads] = await Promise.all([
    Lead.countDocuments(query),
    Lead.find(query).sort({ createdAt: -1 }).skip(requestedSkip).limit(pageSize).lean(),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(requestedPage, totalPages);

  // Only re-query if requested page exceeded totalPages (e.g., after deleting last item on a page)
  const leads =
    safePage === requestedPage
      ? initialLeads
      : await Lead.find(query)
          .sort({ createdAt: -1 })
          .skip((safePage - 1) * pageSize)
          .limit(pageSize)
          .lean();

  return {
    leads: serializeDoc(leads),
    totalCount,
    page: safePage,
    pageSize,
    totalPages,
  };
}

/**
 * Fetches a single serialized Lead by MongoDB ID.
 */
export async function fetchLeadById(id: string) {
  await connectDB();
  const lead = await Lead.findById(id).lean();
  return serializeDoc(lead);
}

/**
 * Fetches all ChatLogs linked to a lead (by leadId, senderPsid, email, or phone digits)
 * and backfills unlinked chats in a single bulk updateMany.
 */
export async function fetchChatLogsForLead(leadId: string) {
  try {
    await connectDB();
    const lead = await Lead.findById(leadId)
      .select('_id senderPsid email phoneNumber')
      .lean();
    if (!lead) return [];

    const queryConditions: Record<string, any>[] = [{ leadId: lead._id }];

    if (lead.senderPsid) {
      queryConditions.push({ senderPsid: lead.senderPsid });
    }

    if (lead.email) {
      const cleanEmail = lead.email.toLowerCase().trim();
      queryConditions.push({ 'rawWebhookPayload.visitor.email': cleanEmail });
      queryConditions.push({ 'messages.content': cleanEmail });
    }

    if (lead.phoneNumber) {
      const cleanDigits = normalizePhoneDigits(lead.phoneNumber).slice(-7);
      if (cleanDigits.length >= 7) {
        queryConditions.push({ 'messages.content': { $regex: cleanDigits } });
        queryConditions.push({ 'rawWebhookPayload.visitor.phone': { $regex: cleanDigits } });
      }
    }

    const rawChatLogs = await ChatLogModel.find({ $or: queryConditions })
      .sort({ updatedAt: -1 })
      .lean();

    // Auto-heal: backfill leadId on any unlinked chats in a single DB roundtrip
    const unlinkedIds = rawChatLogs.filter((c: any) => !c.leadId).map((c: any) => c._id);
    if (unlinkedIds.length > 0) {
      await ChatLogModel.updateMany(
        { _id: { $in: unlinkedIds } },
        { $set: { leadId: lead._id } }
      ).catch(() => {});
    }

    return sanitizeChatLogs(rawChatLogs);
  } catch (error) {
    console.error('Error retrieving chat logs for lead:', error);
    return [];
  }
}
