import connectDB from '@/lib/mongodb';
import Lead, { type LeadStanding } from '@/models/Lead';
import CallLog from '@/models/CallLog';
import ChatLogModel from '@/models/ChatLog';
import { initiateChatToCall } from '@/lib/chatToCall';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { inngest } from '@/inngest/client';
import { getCurrentAgentId, getSelectedPhoneNumber } from '@/actions/agent.actions';
import { createBatchCallAction } from '@/actions/batch.actions';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { fail, getAuthorName, getErrorMessage, isValidEmail, ok } from '@/lib/shared';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { isWebsiteLiveLead } from '@/lib/callGreetingBuilder';
import { autoLinkExistingChatToLead } from '@/lib/leadChatLookup';
import { resolvePpcStamp } from './ppcCallPolicy.service';

const VALID_LEAD_STANDINGS: LeadStanding[] = ['open', 'closed', 'dead'];

function normalizeUniqueIds(ids: string[]): string[] {
  return Array.from(
    new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))
  );
}

export interface ImportLeadsPayload {
  leads: Array<{
    phoneNumber: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    company?: string;
    bookTopic?: string;
    writingStage?: string;
    context?: string;
  }>;
  launchBatch?: boolean;
  batchName?: string;
  agentId?: string;
}

/**
 * Creates a single new lead from FormData and optionally triggers an immediate or delayed auto-call.
 */
export async function createNewLead(formData: FormData) {
  await connectDB();

  const firstName = String(formData.get('firstName') || '').trim();
  const lastName = String(formData.get('lastName') || '').trim();
  const phoneNumber = String(formData.get('phoneNumber') || '').trim();
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const company = String(formData.get('company') || '').trim();
  const context = String(formData.get('context') || '').trim();
  const bookTopic = String(formData.get('bookTopic') || '').trim();
  const writingStage = String(formData.get('writingStage') || '').trim();
  const leadOrigin = String(formData.get('leadOrigin') || 'signup_form').trim();
  const callType = (formData.get('callType') as 'manual' | 'auto') || 'manual';
  const callDelayMinutes = parseInt(formData.get('callDelayMinutes') as string) || 0;

  const originMap: Record<string, { source: string; leadSource: string }> = {
    signup_form: { source: 'Website Sign Up', leadSource: 'signup_form' },
    live_chat: { source: 'Website Live Chat', leadSource: 'Website Live Chat' },
    crm_direct: { source: 'Direct CRM Entry', leadSource: 'crm_direct' },
    smm: { source: 'Social Media', leadSource: 'Social Media Messenger' },
  };
  const resolvedOrigin = originMap[leadOrigin] || originMap.signup_form;
  const isWebsiteOrigin = leadOrigin === 'signup_form' || leadOrigin === 'live_chat';
  const ppcStamp = isWebsiteOrigin ? await resolvePpcStamp() : null;

  const lead = await Lead.create({
    firstName,
    lastName: lastName || '',
    phoneNumber,
    email: email || undefined,
    company: company || undefined,
    context: context || undefined,
    bookTopic: bookTopic || undefined,
    writingStage: writingStage || undefined,
    source: resolvedOrigin.source,
    leadSource: resolvedOrigin.leadSource,
    ...(ppcStamp || {}),
    ...(leadOrigin === 'signup_form'
      ? {
          signupMetadata: {
            fullName: `${firstName} ${lastName}`.trim(),
            message: context || undefined,
            formName: 'CRM Manual Sign Up Entry',
          },
        }
      : {}),
    callType,
    callDelayMinutes,
    status: 'new',
    callStatus: 'pending',
  });

  await autoLinkExistingChatToLead({
    leadId: lead._id,
    phoneNumber,
    email,
  });

  if (callType === 'auto') {
    const isLive = isWebsiteLiveLead({ lead });
    const [activeCreds, fetchedAgentId, fetchedPhoneId] = await Promise.all([
      getActiveChatToCallCredentials(isLive ? 'live' : 'smm'),
      isLive ? Promise.resolve(null) : getCurrentAgentId(),
      isLive ? Promise.resolve(null) : getSelectedPhoneNumber(),
    ]);
    const currentAgentId = isLive ? activeCreds.agentId : fetchedAgentId || activeCreds.agentId;
    const agentPhoneNumberId = isLive ? activeCreds.agentPhoneNumberId : fetchedPhoneId || activeCreds.agentPhoneNumberId;

    if (callDelayMinutes && callDelayMinutes > 0) {
      await inngest.send({
        name: 'calls/initiate',
        data: {
          leadId: lead._id.toString(),
          agentId: currentAgentId,
          agentPhoneNumberId,
        },
      });
    } else {
      await initiateChatToCall({
        sessionId: `lead_${lead._id.toString()}`,
        leadId: lead._id.toString(),
        phoneNumber: lead.phoneNumber,
        fullName: getAuthorName(lead, ''),
        email: lead.email,
        bookTopic: lead.bookTopic,
        writingStage: lead.writingStage,
        callReason: lead.context,
        agentId: currentAgentId,
        agentPhoneNumberId,
        channel: isLive ? 'live' : 'smm',
        advisorName: isLive ? LIVE_CHAT_ADVISOR.name : undefined,
        triggerSource: 'lead_auto_immediate_direct',
      });
    }
  }

  return lead;
}

/**
 * Bulk-imports leads from Excel/CSV using a single pre-fetch query + MongoDB bulkWrite
 * (eliminating the previous N+1 findOne/save loop), and optionally launches a batch call.
 */
export async function importLeads(payload: ImportLeadsPayload) {
  try {
    if (!payload.leads || payload.leads.length === 0) {
      return fail('No lead records provided to import.');
    }

    await connectDB();

    const uniquePhones = Array.from(
      new Set(payload.leads.map((item) => item.phoneNumber.trim()).filter(Boolean))
    );

    // 1. Pre-fetch all matching existing leads in ONE query instead of N findOne calls
    const existingDocs = await Lead.find({ phoneNumber: { $in: uniquePhones } }).lean();
    const existingByPhone = new Map<string, any>();
    for (const doc of existingDocs) {
      existingByPhone.set(doc.phoneNumber, doc);
    }

    const bulkOps: any[] = [];
    const leadsForBatch = [];

    for (const item of payload.leads) {
      const cleanPhone = item.phoneNumber.trim();
      const fName = item.firstName?.trim() || 'there';
      const lName = item.lastName?.trim() || '';
      const existingLead = existingByPhone.get(cleanPhone);

      if (existingLead) {
        const setFields: Record<string, any> = {};
        if (item.email && !existingLead.email) setFields.email = item.email;
        if (item.company && !existingLead.company) setFields.company = item.company;
        if (item.bookTopic && !existingLead.bookTopic) setFields.bookTopic = item.bookTopic;
        if (item.writingStage && !existingLead.writingStage) setFields.writingStage = item.writingStage;
        if (item.context) {
          setFields.context = buildLeadConversationContext({
            objectiveNote: item.context,
            existingContext: existingLead.context,
          });
        }
        if (payload.launchBatch && payload.batchName) {
          setFields.batchName = payload.batchName;
          setFields.callStatus = 'initiating';
        }

        // Update local cache in case the same phone appears twice in the same import file
        Object.assign(existingLead, setFields);

        // Only emit an updateOne op for leads already in DB (new in-memory inserts already have updated fields)
        if (existingLead._id && Object.keys(setFields).length > 0) {
          bulkOps.push({
            updateOne: {
              filter: { _id: existingLead._id },
              update: { $set: setFields },
            },
          });
        }
      } else {
        const newDoc = {
          firstName: fName,
          lastName: lName,
          phoneNumber: cleanPhone,
          email: item.email?.trim(),
          company: item.company?.trim(),
          bookTopic: item.bookTopic?.trim(),
          writingStage: item.writingStage?.trim(),
          context: item.context?.trim(),
          source: payload.launchBatch ? 'batch_import' : 'excel_import',
          batchName: payload.launchBatch ? payload.batchName : undefined,
          status: 'new',
          callStatus: payload.launchBatch ? 'initiating' : 'pending',
          callType: payload.launchBatch ? 'auto' : 'manual',
        };
        bulkOps.push({ insertOne: { document: newDoc } });
        // Store reference to newDoc directly so duplicate rows in the same file enrich it before bulkWrite
        existingByPhone.set(cleanPhone, newDoc);
      }

      leadsForBatch.push({
        phoneNumber: cleanPhone,
        firstName: fName,
        lastName: lName,
        email: item.email,
        company: item.company,
        bookTopic: item.bookTopic,
        writingStage: item.writingStage,
        context: item.context,
      });
    }

    if (bulkOps.length > 0) {
      await Lead.bulkWrite(bulkOps, { ordered: false });
    }

    let batchResult = null;
    if (payload.launchBatch) {
      const bName = payload.batchName || `Batch Campaign - ${new Date().toLocaleDateString()}`;
      batchResult = await createBatchCallAction({
        callName: bName,
        agentId: payload.agentId,
        recipients: leadsForBatch,
      });
    }

    return ok({
      importedCount: payload.leads.length,
      launchedBatch: payload.launchBatch || false,
      batchResult,
    });
  } catch (error: unknown) {
    console.error('Error importing leads:', error);
    return fail(error, 'Failed to import leads.');
  }
}

export async function updateLeadFollowUp(
  leadId: string,
  data: {
    preferredCallbackTime?: string;
    followUpNotes?: string;
    followUpStatus?: string;
    context?: string;
  }
) {
  try {
    await connectDB();
    await Lead.updateOne({ _id: leadId }, { $set: data });
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to update lead follow-up.');
  }
}

export async function updateLeadEmail(leadId: string, email: string) {
  try {
    const cleanEmail = (email || '').trim();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      return fail('Please enter a valid email address.');
    }

    await connectDB();
    const lead = await Lead.findById(leadId).select('_id senderPsid emailDraft').lean();
    if (!lead) {
      return fail('Lead not found.');
    }

    if (cleanEmail) {
      const updateSet: Record<string, any> = { email: cleanEmail };
      if (lead.emailDraft && !lead.emailDraft.recipientEmail) {
        updateSet['emailDraft.recipientEmail'] = cleanEmail;
      }

      await Promise.all([
        Lead.updateOne({ _id: leadId }, { $set: updateSet }),
        ChatLogModel.updateMany(
          {
            $or: [
              { leadId: lead._id },
              ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : []),
            ],
            $and: [
              {
                $or: [
                  { 'followUpEmailDraft.recipientEmail': { $exists: false } },
                  { 'followUpEmailDraft.recipientEmail': '' },
                ],
              },
            ],
          },
          { $set: { 'followUpEmailDraft.recipientEmail': cleanEmail } }
        ).catch(() => null),
      ]);
    } else {
      await Lead.updateOne({ _id: leadId }, { $unset: { email: '' } });
    }

    return ok({ email: cleanEmail });
  } catch (error: unknown) {
    return fail(error, 'Failed to update lead email.');
  }
}

export async function deleteLeadWithHistory(leadId: string) {
  try {
    await connectDB();
    await Promise.all([
      CallLog.deleteMany({ leadId }),
      Lead.findByIdAndDelete(leadId),
    ]);
    return ok();
  } catch (error: unknown) {
    console.error('Error deleting lead:', error);
    return fail(error, 'Failed to delete lead.');
  }
}

export async function bulkDeleteLeads(leadIds: string[]) {
  try {
    const validIds = normalizeUniqueIds(leadIds);
    if (validIds.length === 0) {
      return { success: false as const, error: 'No leads selected for deletion.', deletedCount: 0 };
    }

    await connectDB();
    const [, result] = await Promise.all([
      CallLog.deleteMany({ leadId: { $in: validIds } }),
      Lead.deleteMany({ _id: { $in: validIds } }),
    ]);

    return ok({ deletedCount: result.deletedCount ?? validIds.length });
  } catch (error: unknown) {
    console.error('Error bulk deleting leads:', error);
    return {
      success: false as const,
      error: getErrorMessage(error, 'Failed to delete selected leads.'),
      deletedCount: 0,
    };
  }
}

export async function updateLeadStanding(leadId: string, standing: LeadStanding) {
  try {
    if (!leadId || !VALID_LEAD_STANDINGS.includes(standing)) {
      return fail('Invalid lead standing value.');
    }

    await connectDB();

    const updateDoc: Record<string, any> = {
      $set: { leadStanding: standing },
    };

    // Marking a lead Dead or Closed resolves any pending stay-open approval
    if (standing === 'dead') {
      updateDoc.$set.stayOpenApprovalRequired = false;
      updateDoc.$set.stayOpenApprovalReason = null;
      updateDoc.$unset = { activeScheduleToken: '' };
    } else if (standing === 'closed') {
      updateDoc.$set.stayOpenApprovalRequired = false;
      updateDoc.$set.stayOpenApprovalReason = null;
    }

    const updated = await Lead.findByIdAndUpdate(leadId, updateDoc, { new: true })
      .select('_id')
      .lean();
    if (!updated) {
      return fail('Lead not found.');
    }

    return ok({ leadStanding: standing });
  } catch (error: unknown) {
    console.error('Error updating lead standing:', error);
    return fail(error, 'Failed to update lead standing.');
  }
}

export async function approveLeadStayOpen(leadId: string) {
  try {
    if (!leadId) {
      return fail('Lead ID is required.');
    }

    await connectDB();

    const updated = await Lead.findByIdAndUpdate(
      leadId,
      {
        $set: {
          leadStanding: 'open',
          stayOpenApprovalRequired: false,
          stayOpenApprovalReason: null,
          stayOpenApprovedAt: new Date(),
          callAttempts: 0,
          followUpStatus: 'none',
        },
      },
      { new: true }
    )
      .select('_id')
      .lean();

    if (!updated) {
      return fail('Lead not found.');
    }

    return ok();
  } catch (error: unknown) {
    console.error('Error approving lead to stay open:', error);
    return fail(error, 'Failed to approve lead.');
  }
}

export async function bulkUpdateLeadStanding(leadIds: string[], standing: LeadStanding) {
  try {
    if (!VALID_LEAD_STANDINGS.includes(standing)) {
      return { success: false as const, error: 'Invalid lead standing value.', updatedCount: 0 };
    }

    const validIds = normalizeUniqueIds(leadIds);
    if (validIds.length === 0) {
      return { success: false as const, error: 'No leads selected.', updatedCount: 0 };
    }

    await connectDB();

    const updateDoc: Record<string, any> = {
      $set: { leadStanding: standing },
    };
    if (standing === 'dead') {
      updateDoc.$unset = { activeScheduleToken: '' };
    }

    const result = await Lead.updateMany({ _id: { $in: validIds } }, updateDoc);

    return ok({
      leadStanding: standing,
      updatedCount: result.modifiedCount ?? validIds.length,
    });
  } catch (error: unknown) {
    console.error('Error bulk updating lead standing:', error);
    return {
      success: false as const,
      error: getErrorMessage(error, 'Failed to update lead standing.'),
      updatedCount: 0,
    };
  }
}
