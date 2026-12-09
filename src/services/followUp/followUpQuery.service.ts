import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import CallLogModel from '@/models/CallLog';
import { getAuthorName } from '@/lib/shared';
import { brandFilter } from '@/lib/shared/brandFilter';
import { DEFAULT_BRAND, type BrandKey } from '@/lib/brands';

export interface ScheduledCallView {
  leadId: string;
  name: string;
  phoneNumber: string;
  email?: string;
  bookTopic?: string;
  writingStage?: string;
  callStatus: string;
  preferredCallbackTime?: string;
  preferredTimezone?: string;
  callDelayMinutes?: number;
  followUpStatus?: string;
  followUpNotes?: string;
  context?: string;
  lastCallOutcome?: string;
  createdAt: string;
  updatedAt: string;
  chatId?: string;
  platform?: 'messenger' | 'instagram' | 'web';
  profilePic?: string;
  emailSent?: boolean;
  lastEmailSentAt?: string;
  lastEmailSubject?: string;
  lastEmailScenario?: string;
  emailDraftStatus?: 'none' | 'pending_approval' | 'sent' | 'dismissed';
  emailDraftSubject?: string;
}

export interface CompletedFollowUpView {
  id: string;
  leadId: string;
  name: string;
  phoneNumber: string;
  email?: string;
  bookTopic?: string;
  writingStage?: string;
  status: string;
  requestedTimeText?: string;
  delayMinutes?: number;
  scheduledFor?: string;
  preferredTimezone?: string;
  triggerSource?: string;
  scheduleToken?: string;
  conversationId?: string;
  callLogId?: string;
  durationSecs?: number;
  callOutcome?: string;
  outcomeSummary?: string;
  errorReason?: string;
  recordingUrl?: string;
  scheduledAt: string;
  executedAt?: string;
  completedAt?: string;
  chatId?: string;
  platform?: 'messenger' | 'instagram' | 'web';
  emailSent?: boolean;
  lastEmailSentAt?: string;
  lastEmailSubject?: string;
  lastEmailScenario?: string;
  emailDraftStatus?: 'none' | 'pending_approval' | 'sent' | 'dismissed';
  emailDraftSubject?: string;
}

interface LinkedChatSummary {
  _id: string;
  platform: string;
  followUpEmailDraft?: any;
}

// Lean projections avoid transferring heavy email bodies, full transcripts, and raw callAnalysis blobs
const SCHEDULED_LEAD_FIELDS =
  '_id firstName lastName phoneNumber email bookTopic writingStage callStatus preferredCallbackTime preferredTimezone callDelayMinutes followUpStatus followUpNotes context lastCallOutcome createdAt updatedAt senderPsid profilePic lastEmailSentAt lastEmailSubject lastEmailScenario emailDraft.status emailDraft.subject emailDraft.scenario emailHistory.sentAt emailHistory.subject';

const COMPLETED_LEAD_FIELDS =
  '_id firstName lastName phoneNumber email bookTopic writingStage preferredTimezone followUpStatus followUpHistory lastConversationId lastCallOutcome lastCallSummary callSummary recordingUrl createdAt updatedAt senderPsid lastEmailSentAt lastEmailSubject lastEmailScenario emailDraft.status emailDraft.subject emailDraft.scenario emailHistory.sentAt emailHistory.subject';

const COMPLETED_CALLLOG_FIELDS =
  '_id leadId elevenlabsConversationId callStatus callOutcome callSummary callErrorReason callDurationSecs recordingUrl scheduledFor triggerSource scheduleToken bookTopic writingStage createdAt updatedAt';

const LINKED_CHAT_FIELDS = '_id leadId senderPsid platform followUpEmailDraft.status followUpEmailDraft.subject followUpEmailDraft.sentAt';

/* -------------------------------------------------------------------------- */
/* Shared Pure Helpers                                                        */
/* -------------------------------------------------------------------------- */

function toIso(value?: Date | string | null): string | undefined {
  if (!value) return undefined;
  return new Date(value).toISOString();
}

function buildChatLookup(chats: any[]) {
  const byLeadId = new Map<string, LinkedChatSummary>();
  const byPsid = new Map<string, LinkedChatSummary>();

  for (const c of chats) {
    const summary: LinkedChatSummary = {
      _id: String(c._id),
      platform: (c.platform as string) || 'messenger',
      followUpEmailDraft: c.followUpEmailDraft,
    };
    if (c.leadId) byLeadId.set(String(c.leadId), summary);
    if (c.senderPsid) byPsid.set(c.senderPsid, summary);
  }

  return {
    findForLead(leadId: string, senderPsid?: string | null): LinkedChatSummary | undefined {
      return byLeadId.get(leadId) || (senderPsid ? byPsid.get(senderPsid) : undefined);
    },
  };
}

function resolveLeadEmailMeta(lead: any, linkedChat?: LinkedChatSummary) {
  const leadHistory = Array.isArray(lead?.emailHistory) ? lead.emailHistory : [];
  const chatDraft = linkedChat?.followUpEmailDraft;
  const emailSent = Boolean(
    lead?.lastEmailSentAt ||
      leadHistory.length > 0 ||
      lead?.emailDraft?.status === 'sent' ||
      chatDraft?.status === 'sent'
  );
  const lastEmailSentAt =
    toIso(lead?.lastEmailSentAt) ||
    toIso(leadHistory[0]?.sentAt) ||
    toIso(chatDraft?.sentAt);
  const lastEmailSubject =
    lead?.lastEmailSubject ||
    leadHistory[0]?.subject ||
    (chatDraft?.status === 'sent' ? chatDraft?.subject : undefined);
  const emailDraftStatus: 'none' | 'pending_approval' | 'sent' | 'dismissed' =
    lead?.emailDraft?.status ||
    (chatDraft?.status === 'draft_ready' ? 'pending_approval' : chatDraft?.status || 'none');

  return {
    emailSent,
    lastEmailSentAt,
    lastEmailSubject: lastEmailSubject || undefined,
    lastEmailScenario: lead?.lastEmailScenario || lead?.emailDraft?.scenario || undefined,
    emailDraftStatus,
    emailDraftSubject: lead?.emailDraft?.subject || chatDraft?.subject || undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* Public Follow-Up Query Service API                                         */
/* -------------------------------------------------------------------------- */

/**
 * Lists up to 100 leads with scheduled, overdue, or callback-requested voice follow-ups,
 * enriched with linked chat metadata and email outreach status.
 */
export async function fetchScheduledCalls(brand: BrandKey = DEFAULT_BRAND): Promise<ScheduledCallView[]> {
  try {
    await connectDB();

    const leads: any[] = await LeadModel.find({
      ...brandFilter(brand),
      phoneNumber: { $exists: true, $ne: '' },
      followUpStatus: { $nin: ['opt_out', 'cancelled', 'completed'] },
      callStatus: { $nin: ['cancelled'] },
      $or: [
        { callStatus: { $in: ['scheduled', 'overdue'] } },
        { status: { $in: ['scheduled', 'dropped_needs_review', 'awaiting_callback'] } },
        { preferredCallbackTime: { $exists: true, $ne: '' }, callStatus: { $ne: 'completed' } },
        {
          followUpStatus: {
            $in: [
              'overdue_needs_review',
              'manual_redial_recommended',
              'manual_review_required',
              'awaiting_client_callback',
              'callback_requested',
            ],
          },
        },
        { followUpStatus: { $in: ['scheduled', 'follow_up_needed'] }, callStatus: { $ne: 'completed' } },
      ],
    })
      .select(SCHEDULED_LEAD_FIELDS)
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();

    if (leads.length === 0) return [];

    const leadIds = leads.map((l) => l._id);
    const senderPsids = leads.map((l) => l.senderPsid).filter(Boolean);

    const chats = await ChatLogModel.find({
      $or: [
        { leadId: { $in: leadIds } },
        ...(senderPsids.length > 0 ? [{ senderPsid: { $in: senderPsids } }] : []),
      ],
    })
      .select(LINKED_CHAT_FIELDS)
      .lean();

    const chatLookup = buildChatLookup(chats);
    const nowIso = new Date().toISOString();

    return leads.map((l) => {
      const lid = String(l._id);
      const linkedChat = chatLookup.findForLead(lid, l.senderPsid);
      const emailMeta = resolveLeadEmailMeta(l, linkedChat);

      return {
        leadId: lid,
        name: getAuthorName(l),
        phoneNumber: l.phoneNumber,
        email: l.email || undefined,
        bookTopic: l.bookTopic || undefined,
        writingStage: l.writingStage || undefined,
        callStatus: l.callStatus || 'scheduled',
        preferredCallbackTime: l.preferredCallbackTime || undefined,
        preferredTimezone: l.preferredTimezone || undefined,
        callDelayMinutes: l.callDelayMinutes || undefined,
        followUpStatus: l.followUpStatus || undefined,
        followUpNotes: l.followUpNotes || undefined,
        context: l.context || undefined,
        lastCallOutcome: l.lastCallOutcome || undefined,
        createdAt: toIso(l.createdAt) || nowIso,
        updatedAt: toIso(l.updatedAt) || nowIso,
        chatId: linkedChat?._id,
        platform: (linkedChat?.platform as any) || undefined,
        profilePic: l.profilePic || undefined,
        ...emailMeta,
      };
    });
  } catch (error) {
    console.error('Error listing scheduled calls:', error);
    return [];
  }
}

/**
 * Lists completed/executed/skipped/cancelled follow-ups with rich outcome details.
 * Optimized to run initial queries in parallel and only fetch missing Lead / CallLog docs.
 */
export async function fetchCompletedFollowUps(brand: BrandKey = DEFAULT_BRAND): Promise<CompletedFollowUpView[]> {
  try {
    await connectDB();

    // 1. Fetch leads with follow-up history and scheduled call logs concurrently
    const [leadsWithHistory, scheduledLogs] = await Promise.all([
      LeadModel.find({
        ...brandFilter(brand),
        phoneNumber: { $exists: true, $ne: '' },
        $or: [
          { 'followUpHistory.0': { $exists: true } },
          { followUpStatus: 'completed' },
        ],
      })
        .select(COMPLETED_LEAD_FIELDS)
        .sort({ updatedAt: -1 })
        .limit(150)
        .lean() as Promise<any[]>,
      CallLogModel.find({
        $or: [
          { scheduleToken: { $exists: true, $nin: [null, ''] } },
          { triggerSource: /schedule|followup|callback|retry/i },
        ],
      })
        .select(COMPLETED_CALLLOG_FIELDS)
        .sort({ createdAt: -1 })
        .limit(100)
        .lean() as Promise<any[]>,
    ]);

    // 2. Index already-loaded leads and call logs to avoid redundant DB re-fetches
    const leadMap = new Map<string, any>();
    const allLeadIds = new Set<string>();
    const allSenderPsids = new Set<string>();
    const missingConvIds = new Set<string>();

    const callLogMap = new Map<string, any>();
    for (const cl of scheduledLogs) {
      callLogMap.set(String(cl._id), cl);
      if (cl.elevenlabsConversationId) callLogMap.set(cl.elevenlabsConversationId, cl);
    }

    for (const l of leadsWithHistory) {
      const lid = String(l._id);
      leadMap.set(lid, l);
      allLeadIds.add(lid);
      if (l.senderPsid) allSenderPsids.add(l.senderPsid);
      if (l.lastConversationId && !callLogMap.has(l.lastConversationId)) {
        missingConvIds.add(l.lastConversationId);
      }
      for (const h of l.followUpHistory || []) {
        if (h.conversationId && !callLogMap.has(h.conversationId)) {
          missingConvIds.add(h.conversationId);
        }
      }
    }

    const missingLeadIds: string[] = [];
    for (const cl of scheduledLogs) {
      if (cl.leadId) {
        const lid = String(cl.leadId);
        allLeadIds.add(lid);
        if (!leadMap.has(lid)) missingLeadIds.push(lid);
      }
    }

    const idList = Array.from(allLeadIds);
    const uniqueMissingLeadIds = Array.from(new Set(missingLeadIds));
    const uniqueMissingConvIds = Array.from(missingConvIds);

    // 3. Fetch ONLY missing leads, missing call logs, and linked chats in parallel
    const [extraLeads, chats, callLogsByConv] = await Promise.all([
      uniqueMissingLeadIds.length > 0
        ? (LeadModel.find({ _id: { $in: uniqueMissingLeadIds } })
            .select(COMPLETED_LEAD_FIELDS)
            .lean() as Promise<any[]>)
        : Promise.resolve([]),
      idList.length > 0 || allSenderPsids.size > 0
        ? (ChatLogModel.find({
            $or: [
              ...(idList.length > 0 ? [{ leadId: { $in: idList } }] : []),
              ...(allSenderPsids.size > 0 ? [{ senderPsid: { $in: Array.from(allSenderPsids) } }] : []),
            ],
          })
            .select(LINKED_CHAT_FIELDS)
            .lean() as Promise<any[]>)
        : Promise.resolve([]),
      uniqueMissingConvIds.length > 0
        ? (CallLogModel.find({ elevenlabsConversationId: { $in: uniqueMissingConvIds } })
            .select(COMPLETED_CALLLOG_FIELDS)
            .lean() as Promise<any[]>)
        : Promise.resolve([]),
    ]);

    for (const l of extraLeads) {
      leadMap.set(String(l._id), l);
    }
    for (const cl of callLogsByConv) {
      callLogMap.set(String(cl._id), cl);
      if (cl.elevenlabsConversationId) callLogMap.set(cl.elevenlabsConversationId, cl);
    }

    const chatLookup = buildChatLookup(chats);
    const rows: CompletedFollowUpView[] = [];
    const seenKeys = new Set<string>();
    const nowIso = new Date().toISOString();

    for (const l of leadsWithHistory) {
      const lid = String(l._id);
      const linkedChat = chatLookup.findForLead(lid, l.senderPsid);
      const emailMeta = resolveLeadEmailMeta(l, linkedChat);
      const name = getAuthorName(l);
      const history: any[] = Array.isArray(l.followUpHistory) ? l.followUpHistory : [];

      for (const h of history) {
        if (h.status === 'scheduled' || h.status === 'rescheduled') continue;

        const linkedLog =
          (h.conversationId ? callLogMap.get(h.conversationId) : undefined) ||
          (h.callLogId ? callLogMap.get(h.callLogId) : undefined);

        const dedupKey = h.conversationId || `${lid}_${h.scheduleToken}`;
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);

        rows.push({
          id: `${lid}_${h.scheduleToken}`,
          leadId: lid,
          name,
          phoneNumber: l.phoneNumber,
          email: l.email || undefined,
          bookTopic: l.bookTopic || undefined,
          writingStage: l.writingStage || undefined,
          status: h.status || 'completed',
          requestedTimeText: h.requestedTimeText || undefined,
          delayMinutes: h.delayMinutes || undefined,
          scheduledFor: h.scheduledFor || undefined,
          preferredTimezone: l.preferredTimezone || undefined,
          triggerSource: h.triggerSource || linkedLog?.triggerSource || undefined,
          scheduleToken: h.scheduleToken,
          conversationId: h.conversationId || linkedLog?.elevenlabsConversationId || undefined,
          callLogId: h.callLogId || (linkedLog ? String(linkedLog._id) : undefined),
          durationSecs: h.durationSecs ?? linkedLog?.callDurationSecs ?? undefined,
          callOutcome: h.callOutcome || linkedLog?.callOutcome || undefined,
          outcomeSummary: h.outcomeSummary || linkedLog?.callSummary || l.lastCallSummary || undefined,
          errorReason: h.errorReason || linkedLog?.callErrorReason || undefined,
          recordingUrl: h.recordingUrl || linkedLog?.recordingUrl || l.recordingUrl || undefined,
          scheduledAt: toIso(h.scheduledAt) || toIso(l.updatedAt) || nowIso,
          executedAt: toIso(h.executedAt),
          completedAt: toIso(h.completedAt),
          chatId: linkedChat?._id,
          platform: (linkedChat?.platform as any) || undefined,
          ...emailMeta,
        });
      }

      if (history.length === 0 && l.followUpStatus === 'completed') {
        const linkedLog = l.lastConversationId ? callLogMap.get(l.lastConversationId) : undefined;
        const dedupKey = l.lastConversationId || `lead_${lid}`;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          rows.push({
            id: dedupKey,
            leadId: lid,
            name,
            phoneNumber: l.phoneNumber,
            email: l.email || undefined,
            bookTopic: l.bookTopic || undefined,
            writingStage: l.writingStage || undefined,
            status: l.lastCallOutcome === 'voicemail' ? 'voicemail' : 'completed',
            preferredTimezone: l.preferredTimezone || undefined,
            conversationId: l.lastConversationId || undefined,
            callLogId: linkedLog ? String(linkedLog._id) : undefined,
            durationSecs: linkedLog?.callDurationSecs ?? undefined,
            callOutcome: l.lastCallOutcome || linkedLog?.callOutcome || undefined,
            outcomeSummary: l.lastCallSummary || l.callSummary || linkedLog?.callSummary || undefined,
            recordingUrl: l.recordingUrl || linkedLog?.recordingUrl || undefined,
            scheduledAt: toIso(l.createdAt) || nowIso,
            completedAt: toIso(l.updatedAt) || nowIso,
            chatId: linkedChat?._id,
            platform: (linkedChat?.platform as any) || undefined,
            ...emailMeta,
          });
        }
      }
    }

    for (const cl of scheduledLogs) {
      const dedupKey = cl.elevenlabsConversationId || String(cl._id);
      if (seenKeys.has(dedupKey)) continue;
      if (cl.callStatus === 'initiating' || cl.callStatus === 'in_progress') continue;
      const l = leadMap.get(String(cl.leadId));
      if (!l) continue;
      seenKeys.add(dedupKey);

      const lid = String(l._id);
      const linkedChat = chatLookup.findForLead(lid, l.senderPsid);
      const emailMeta = resolveLeadEmailMeta(l, linkedChat);
      const mappedStatus =
        cl.callOutcome === 'voicemail' || cl.callOutcome === 'no_answer'
          ? 'voicemail'
          : cl.callStatus === 'failed'
            ? 'failed'
            : 'completed';

      rows.push({
        id: String(cl._id),
        leadId: lid,
        name: getAuthorName(l),
        phoneNumber: l.phoneNumber,
        email: l.email || undefined,
        bookTopic: cl.bookTopic || l.bookTopic || undefined,
        writingStage: cl.writingStage || l.writingStage || undefined,
        status: mappedStatus,
        scheduledFor: cl.scheduledFor || undefined,
        preferredTimezone: l.preferredTimezone || undefined,
        triggerSource: cl.triggerSource || 'inngest_scheduled_followup',
        scheduleToken: cl.scheduleToken || undefined,
        conversationId: cl.elevenlabsConversationId || undefined,
        callLogId: String(cl._id),
        durationSecs: cl.callDurationSecs ?? undefined,
        callOutcome: cl.callOutcome || cl.callStatus || undefined,
        outcomeSummary: cl.callSummary || undefined,
        errorReason: cl.callErrorReason || undefined,
        recordingUrl: cl.recordingUrl || undefined,
        scheduledAt: toIso(cl.createdAt) || nowIso,
        executedAt: toIso(cl.createdAt),
        completedAt: toIso(cl.updatedAt),
        chatId: linkedChat?._id,
        platform: (linkedChat?.platform as any) || undefined,
        ...emailMeta,
      });
    }

    rows.sort((a, b) => {
      const tA = new Date(a.completedAt || a.executedAt || a.scheduledAt).getTime();
      const tB = new Date(b.completedAt || b.executedAt || b.scheduledAt).getTime();
      return tB - tA;
    });

    return rows.slice(0, 100);
  } catch (error) {
    console.error('Error listing completed follow-ups:', error);
    return [];
  }
}

