import connectDB from '@/lib/mongodb';
import EmailMessage, { IEmailAttachment } from '@/models/EmailMessage';
import Lead from '@/models/Lead';
import { getAuthorName, getErrorMessage, serializeDoc } from '@/lib/shared';
import {
  isLegacyAdvisorPhone,
  resolveAdvisorContactConfig,
  stripTrailingEmailSignature,
} from '@/services/chat/chatFollowUpEmail.service';

export interface EmailListItemView {
  _id: string;
  messageId: string;
  threadId: string;
  direction: 'inbound' | 'outbound' | 'draft';
  status: string;
  from: { name?: string; address: string };
  to: Array<{ name?: string; address: string }>;
  subject: string;
  snippet: string;
  textBody?: string;
  htmlBody?: string;
  attachments?: IEmailAttachment[];
  scenario?: string;
  callScheduledState?: string;
  scheduledTimeText?: string;
  sentBy?: string;
  sentAt?: string;
  receivedAt?: string;
  lead?: {
    _id: string;
    firstName: string;
    lastName: string;
    phoneNumber: string;
    email?: string;
    bookTopic?: string;
    callStatus?: string;
    preferredCallbackTime?: string;
  } | null;
  hasReply?: boolean;
  replyCount?: number;
}

export interface EmailCountsSummary {
  inboxCount: number;
  unreadInboxCount: number;
  sentCount: number;
  draftsCount: number;
}

const LEAD_POPULATE_FIELDS =
  'firstName lastName phoneNumber email bookTopic callStatus preferredCallbackTime';

function mapEmailDocToListItem(d: any, hasReply?: boolean): EmailListItemView {
  const leadDoc = d.leadId as any;
  return {
    _id: String(d._id),
    messageId: d.messageId,
    threadId: d.threadId,
    direction: d.direction,
    status: d.status,
    from: d.from,
    to: d.to,
    subject: d.subject,
    snippet: d.snippet,
    textBody: d.textBody,
    htmlBody: d.htmlBody,
    attachments: d.attachments || [],
    scenario: d.scenario,
    callScheduledState: d.callScheduledState,
    scheduledTimeText: d.scheduledTimeText,
    sentBy: d.sentBy,
    sentAt: d.sentAt ? new Date(d.sentAt).toISOString() : undefined,
    receivedAt: d.receivedAt ? new Date(d.receivedAt).toISOString() : undefined,
    lead: leadDoc
      ? {
          _id: String(leadDoc._id),
          firstName: leadDoc.firstName,
          lastName: leadDoc.lastName,
          phoneNumber: leadDoc.phoneNumber,
          email: leadDoc.email,
          bookTopic: leadDoc.bookTopic,
          callStatus: leadDoc.callStatus,
          preferredCallbackTime: leadDoc.preferredCallbackTime,
        }
      : null,
    ...(hasReply !== undefined ? { hasReply } : {}),
  };
}

async function fetchDraftItems(leadId?: string, search?: string): Promise<EmailListItemView[]> {
  const [draftLeads, contactConfig] = await Promise.all([
    Lead.find({
      'emailDraft.status': 'pending_approval',
      ...(leadId ? { _id: leadId } : {}),
    })
      .sort({ 'emailDraft.generatedAt': -1 })
      .lean(),
    resolveAdvisorContactConfig('live'),
  ]);

  let items: EmailListItemView[] = draftLeads.map((l: any) => {
    const d = l.emailDraft || {};
    const resolvedEmail = (d.advisorEmail || '').trim() || contactConfig.advisorEmail;
    const resolvedPhone = !isLegacyAdvisorPhone(d.advisorPhone)
      ? d.advisorPhone
      : contactConfig.advisorPhone;
    const cleanedBody = stripTrailingEmailSignature(d.body || '', resolvedEmail, resolvedPhone);
    return {
      _id: `draft_${l._id}`,
      messageId: `draft_${l._id}`,
      threadId: `draft_thread_${l._id}`,
      direction: 'draft',
      status: 'pending_approval',
      from: { name: `${d.advisorName || contactConfig.advisorName} (MPH Advisor)`, address: resolvedEmail },
      to: [{ name: d.recipientName || getAuthorName(l, ''), address: d.recipientEmail || l.email || '' }],
      subject: d.subject || 'Draft Follow-Up Email',
      snippet: cleanedBody.replace(/\s+/g, ' ').substring(0, 180),
      textBody: cleanedBody,
      attachments: d.attachments || [],
      scenario: d.scenario,
      callScheduledState: d.callScheduledState,
      scheduledTimeText: d.scheduledTimeText,
      sentBy: d.sentBy || 'llm_auto',
      sentAt: d.generatedAt ? new Date(d.generatedAt).toISOString() : new Date().toISOString(),
      lead: {
        _id: String(l._id),
        firstName: l.firstName,
        lastName: l.lastName,
        phoneNumber: l.phoneNumber,
        email: l.email,
        bookTopic: l.bookTopic,
        callStatus: l.callStatus,
        preferredCallbackTime: l.preferredCallbackTime,
      },
    };
  });

  if (search?.trim()) {
    const s = search.toLowerCase().trim();
    items = items.filter(
      (i) =>
        i.subject.toLowerCase().includes(s) ||
        i.snippet.toLowerCase().includes(s) ||
        i.to[0]?.address.toLowerCase().includes(s) ||
        Boolean(i.lead && getAuthorName(i.lead, '').toLowerCase().includes(s))
    );
  }
  return items;
}

export async function listEmailsForTab(params: {
  tab: 'inbox' | 'sent' | 'drafts';
  search?: string;
  filter?: 'all' | 'unread' | 'needs_reply' | 'matched';
  leadId?: string;
  page?: number;
  limit?: number;
}): Promise<{ success: boolean; items: EmailListItemView[]; counts: EmailCountsSummary; error?: string }> {
  try {
    await connectDB();
    const { tab, search, filter, leadId } = params;
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 50));

    const [unreadInboxCount, inboxCount, sentCount, draftsCount] = await Promise.all([
      EmailMessage.countDocuments({ direction: 'inbound', status: 'unread' }),
      EmailMessage.countDocuments({ direction: 'inbound' }),
      EmailMessage.countDocuments({ direction: 'outbound' }),
      Lead.countDocuments({ 'emailDraft.status': 'pending_approval' }),
    ]);
    const counts: EmailCountsSummary = { inboxCount, unreadInboxCount, sentCount, draftsCount };

    if (tab === 'drafts') {
      const items = await fetchDraftItems(leadId, search);
      return { success: true, items, counts };
    }

    const query: Record<string, any> = { direction: tab === 'inbox' ? 'inbound' : 'outbound' };
    if (tab === 'inbox' && filter === 'unread') query.status = 'unread';
    if (tab === 'inbox' && filter === 'matched') query.leadId = { $exists: true, $ne: null };
    if (leadId) query.leadId = leadId;
    if (search?.trim()) {
      const s = search.trim();
      query.$or = [
        { subject: { $regex: s, $options: 'i' } },
        { snippet: { $regex: s, $options: 'i' } },
        { 'from.address': { $regex: s, $options: 'i' } },
        { 'from.name': { $regex: s, $options: 'i' } },
        { 'to.address': { $regex: s, $options: 'i' } },
      ];
    }

    const docs = await EmailMessage.find(query)
      .sort({ sentAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('leadId', LEAD_POPULATE_FIELDS)
      .lean();

    const threadIds = docs.map((d: any) => d.threadId).filter(Boolean);
    const replies =
      threadIds.length > 0
        ? await EmailMessage.find({ threadId: { $in: threadIds }, direction: 'inbound' })
            .select('threadId')
            .lean()
        : [];
    const replySet = new Set(replies.map((r: any) => r.threadId));

    return {
      success: true,
      items: docs.map((d: any) => mapEmailDocToListItem(d, replySet.has(d.threadId))),
      counts,
    };
  } catch (error: unknown) {
    console.error('[listEmailsForTab error]', error);
    return {
      success: false,
      items: [],
      counts: { inboxCount: 0, unreadInboxCount: 0, sentCount: 0, draftsCount: 0 },
      error: getErrorMessage(error, 'Failed to fetch emails'),
    };
  }
}

export async function getEmailThread(params: {
  threadId?: string;
  leadId?: string;
}): Promise<{ success: boolean; thread: EmailListItemView[]; markedRead?: boolean; error?: string }> {
  try {
    await connectDB();
    const query: Record<string, any> = params.threadId
      ? { threadId: params.threadId }
      : params.leadId
        ? { leadId: params.leadId }
        : {};
    if (Object.keys(query).length === 0) {
      return { success: false, thread: [], error: 'threadId or leadId is required.' };
    }

    const docs = await EmailMessage.find(query)
      .sort({ sentAt: 1, createdAt: 1 })
      .populate('leadId', LEAD_POPULATE_FIELDS)
      .lean();

    const thread = docs.map((d: any) => mapEmailDocToListItem(d));
    let markedRead = false;
    if (thread.some((m) => m.direction === 'inbound' && m.status === 'unread')) {
      await EmailMessage.updateMany(
        { ...query, direction: 'inbound', status: 'unread' },
        { $set: { status: 'read' } }
      );
      markedRead = true;
    }

    return { success: true, thread, markedRead };
  } catch (error: unknown) {
    return { success: false, thread: [], error: getErrorMessage(error, 'Failed to fetch thread') };
  }
}

export async function searchLeadsForEmail(query: string) {
  try {
    await connectDB();
    const selectFields =
      '_id firstName lastName phoneNumber email bookTopic writingStage callStatus preferredCallbackTime';

    if (!query?.trim()) {
      const recent = await Lead.find({}).sort({ updatedAt: -1 }).limit(8).select(selectFields).lean();
      return { success: true, leads: serializeDoc(recent) };
    }

    const q = query.trim();
    const leads = await Lead.find({
      $or: [
        { firstName: { $regex: q, $options: 'i' } },
        { lastName: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { phoneNumber: { $regex: q, $options: 'i' } },
        { bookTopic: { $regex: q, $options: 'i' } },
      ],
    })
      .limit(12)
      .select(selectFields)
      .lean();

    return { success: true, leads: serializeDoc(leads) };
  } catch (error: unknown) {
    return { success: false, leads: [], error: getErrorMessage(error, 'Failed to search leads.') };
  }
}
