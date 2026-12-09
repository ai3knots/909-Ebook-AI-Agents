import connectDB from '@/lib/mongodb';
import ChatLogModel, { IFollowUpEmailDraft } from '@/models/ChatLog';
import LeadModel, { type LeadEmailScenario } from '@/models/Lead';
import CallLogModel from '@/models/CallLog';
import {
  extractAuthorEmail,
  getEmailHumanApprovalRequired,
  inspectLeadCallAndReachabilityState,
  isLegacyAdvisorPhone,
  resolveAdvisorContactConfig,
  stripTrailingEmailSignature,
} from '@/services/chat/chatFollowUpEmail.service';
import { sendFollowUpEmailDirect } from '@/lib/sendFollowUpEmail';
import { fail, getAuthorName, isSocialLead, ok, serializeDoc } from '@/lib/shared';

export interface FollowUpEmailActionResult {
  success: boolean;
  draft?: IFollowUpEmailDraft;
  error?: string;
  messageId?: string;
  sentAt?: Date;
  advisorEmail?: string;
  ccEmail?: string;
}

export async function updateChatFollowUpDraft(params: {
  chatId: string;
  subject?: string;
  body?: string;
  recipientEmail?: string;
  advisorEmail?: string;
  ccEmail?: string;
}) {
  try {
    await connectDB();
    const { chatId, subject, body, recipientEmail, advisorEmail, ccEmail } = params;
    const update: Record<string, any> = { 'followUpEmailDraft.status': 'draft_ready' };
    if (subject !== undefined) update['followUpEmailDraft.subject'] = subject;
    if (body !== undefined) update['followUpEmailDraft.body'] = body;
    if (recipientEmail !== undefined) update['followUpEmailDraft.recipientEmail'] = recipientEmail.trim();
    if (advisorEmail !== undefined) update['followUpEmailDraft.advisorEmail'] = advisorEmail.trim();
    if (ccEmail !== undefined) update['followUpEmailDraft.ccEmail'] = ccEmail.trim();

    const updated = await ChatLogModel.findByIdAndUpdate(chatId, { $set: update }, { new: true }).lean();

    if (updated?.leadId) {
      const leadUpdate: Record<string, any> = { 'emailDraft.status': 'pending_approval' };
      if (subject !== undefined) leadUpdate['emailDraft.subject'] = subject;
      if (body !== undefined) leadUpdate['emailDraft.body'] = body;
      if (recipientEmail !== undefined) leadUpdate['emailDraft.recipientEmail'] = recipientEmail.trim();
      if (advisorEmail !== undefined) leadUpdate['emailDraft.advisorEmail'] = advisorEmail.trim();
      if (ccEmail !== undefined) leadUpdate['emailDraft.ccEmail'] = ccEmail.trim();
      await LeadModel.updateOne({ _id: updated.leadId }, { $set: leadUpdate }).catch(() => null);
    }

    return ok({
      leadId: updated?.leadId ? String(updated.leadId) : undefined,
      draft: updated?.followUpEmailDraft ? serializeDoc(updated.followUpEmailDraft) : undefined,
    });
  } catch (error: unknown) {
    return fail(error, 'Failed to update email draft.');
  }
}

export async function saveLeadEmailDraft(params: {
  leadId: string;
  to?: string;
  subject: string;
  body: string;
  advisorEmail?: string;
  cc?: string;
  scenario?: LeadEmailScenario;
}) {
  try {
    await connectDB();
    const { leadId, to, subject, body, advisorEmail, cc, scenario } = params;
    const lead = await LeadModel.findById(leadId);
    if (!lead) return { success: false, error: 'Lead not found.' };

    const cleanTo = (to ?? lead.emailDraft?.recipientEmail ?? lead.email ?? '').trim();
    const cleanSubject = (subject || '').trim();
    const cleanBody = (body || '').trim();
    if (!cleanSubject || !cleanBody) {
      return { success: false, error: 'Subject and email body cannot be empty.' };
    }

    const contactConfig = await resolveAdvisorContactConfig('live');
    const resolvedAdvisorEmail = (advisorEmail || lead.emailDraft?.advisorEmail || contactConfig.advisorEmail).trim();
    const resolvedCcEmail = cc !== undefined ? cc.trim() : lead.emailDraft?.ccEmail || contactConfig.ccEmail;
    const recipientName = lead.emailDraft?.recipientName || getAuthorName(lead);

    const setFields: Record<string, any> = {
      'emailDraft.status': 'pending_approval',
      'emailDraft.recipientEmail': cleanTo,
      'emailDraft.recipientName': recipientName,
      'emailDraft.subject': cleanSubject,
      'emailDraft.body': cleanBody,
      'emailDraft.advisorName': lead.emailDraft?.advisorName || contactConfig.advisorName,
      'emailDraft.advisorPhone': lead.emailDraft?.advisorPhone || contactConfig.advisorPhone,
      'emailDraft.advisorEmail': resolvedAdvisorEmail,
      'emailDraft.ccEmail': resolvedCcEmail,
      'emailDraft.generatedAt': lead.emailDraft?.generatedAt || new Date(),
    };
    if (scenario) setFields['emailDraft.scenario'] = scenario;
    if (cleanTo && cleanTo.includes('@') && (!lead.email || !lead.email.includes('@'))) {
      setFields.email = cleanTo;
    }

    const [updatedLead] = await Promise.all([
      LeadModel.findByIdAndUpdate(leadId, { $set: setFields }, { new: true }).lean(),
      ChatLogModel.updateMany(
        { $or: [{ leadId: lead._id }, ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : [])] },
        {
          $set: {
            'followUpEmailDraft.status': 'draft_ready',
            'followUpEmailDraft.recipientEmail': cleanTo,
            'followUpEmailDraft.recipientName': recipientName,
            'followUpEmailDraft.subject': cleanSubject,
            'followUpEmailDraft.body': cleanBody,
            'followUpEmailDraft.advisorEmail': resolvedAdvisorEmail,
            'followUpEmailDraft.ccEmail': resolvedCcEmail,
          },
        }
      ).catch(() => null),
    ]);

    return ok({
      draft: updatedLead?.emailDraft ? serializeDoc(updatedLead.emailDraft) : undefined,
    });
  } catch (error: unknown) {
    return fail(error, 'Failed to save draft.');
  }
}

export async function sendChatFollowUpEmail(params: {
  chatId: string;
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  advisorPhone?: string;
  advisorEmail?: string;
  cc?: string;
}): Promise<FollowUpEmailActionResult & { leadId?: string }> {
  try {
    await connectDB();
    const { chatId, to, recipientName, subject, body, advisorPhone, advisorEmail, cc } = params;

    const contactConfig = await resolveAdvisorContactConfig('live');
    const resolvedAdvisorPhone = !isLegacyAdvisorPhone(advisorPhone)
      ? advisorPhone!.trim()
      : contactConfig.advisorPhone;
    const resolvedAdvisorEmail = advisorEmail?.trim() || contactConfig.advisorEmail;
    const cleanBody = stripTrailingEmailSignature(body.trim(), resolvedAdvisorEmail, resolvedAdvisorPhone);

    const sendResult = await sendFollowUpEmailDirect({
      to,
      recipientName,
      subject,
      body: cleanBody,
      advisorName: contactConfig.advisorName,
      advisorPhone: resolvedAdvisorPhone,
      advisorEmail: resolvedAdvisorEmail,
      cc: cc?.trim() || contactConfig.ccEmail,
    });

    const now = new Date();
    const updatedChat = await ChatLogModel.findByIdAndUpdate(
      chatId,
      {
        $set: {
          'followUpEmailDraft.status': 'sent',
          'followUpEmailDraft.recipientEmail': to,
          'followUpEmailDraft.subject': subject,
          'followUpEmailDraft.body': cleanBody,
          'followUpEmailDraft.sentAt': now,
          'followUpEmailDraft.advisorName': contactConfig.advisorName,
          'followUpEmailDraft.advisorPhone': resolvedAdvisorPhone,
          'followUpEmailDraft.advisorEmail': sendResult.advisorEmail || resolvedAdvisorEmail,
          'followUpEmailDraft.ccEmail': sendResult.cc,
          followUpRequired: false,
        },
      },
      { new: true }
    ).lean();

    const syncTasks: Promise<any>[] = [];

    if (updatedChat?.leadId) {
      syncTasks.push(
        (async () => {
          const leadDoc = await LeadModel.findById(updatedChat.leadId);
          if (!leadDoc) return;
          const state = inspectLeadCallAndReachabilityState(leadDoc, undefined, updatedChat);
          const resolvedRecipientName = recipientName || getAuthorName(leadDoc);
          const setFields: Record<string, any> = {
            lastEmailSentAt: now,
            lastEmailSubject: subject,
            lastEmailScenario: state.detectedScenario,
            emailDraft: {
              status: 'sent',
              recipientEmail: to,
              recipientName: resolvedRecipientName,
              subject,
              body: cleanBody,
              advisorName: contactConfig.advisorName,
              advisorPhone: resolvedAdvisorPhone,
              advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
              ccEmail: sendResult.cc,
              scenario: state.detectedScenario,
              callScheduledState: state.callScheduledState,
              scheduledTimeText: state.scheduledTimeText,
              sentAt: now,
              sentBy: 'human_approved',
            },
          };
          if (!leadDoc.email || !leadDoc.email.includes('@')) setFields.email = to;
          await LeadModel.updateOne(
            { _id: leadDoc._id },
            {
              $set: setFields,
              $push: {
                emailHistory: {
                  $each: [
                    {
                      recipientEmail: to,
                      recipientName: resolvedRecipientName,
                      subject,
                      body: cleanBody,
                      advisorName: contactConfig.advisorName,
                      advisorPhone: resolvedAdvisorPhone,
                      advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
                      ccEmail: sendResult.cc,
                      scenario: state.detectedScenario,
                      callScheduledState: state.callScheduledState,
                      scheduledTimeText: state.scheduledTimeText,
                      sentBy: 'human_approved',
                      messageId: sendResult.messageId,
                      sentAt: now,
                    },
                  ],
                  $position: 0,
                },
              },
            }
          ).catch(() => null);
        })()
      );
    }

    syncTasks.push(
      (async () => {
        const EmailMessageModel = (await import('@/models/EmailMessage')).default;
        const outMsgId =
          sendResult.messageId ||
          `<mph-chat-${Date.now()}-${chatId}@marketingandpublishinghousellc.com>`;
        await EmailMessageModel.create({
          messageId: outMsgId,
          threadId: outMsgId,
          leadId: updatedChat?.leadId || undefined,
          direction: 'outbound',
          status: 'sent',
          from: { name: contactConfig.advisorName, address: sendResult.from || resolvedAdvisorEmail },
          to: [{ name: recipientName, address: to }],
          cc: sendResult.cc ? [{ address: sendResult.cc }] : [],
          replyTo: sendResult.advisorEmail || resolvedAdvisorEmail,
          subject: subject.trim(),
          textBody: cleanBody,
          snippet: cleanBody.replace(/\s+/g, ' ').substring(0, 180),
          sentBy: 'human_approved',
          sentAt: now,
        });
      })().catch((e) => console.error('[EmailMessage log error from chat action]', e))
    );

    await Promise.all(syncTasks);

    return {
      success: true,
      leadId: updatedChat?.leadId ? String(updatedChat.leadId) : undefined,
      messageId: sendResult.messageId,
      sentAt: now,
      advisorEmail: sendResult.advisorEmail || resolvedAdvisorEmail,
      ccEmail: sendResult.cc,
    };
  } catch (error: unknown) {
    console.error('Failed to send follow-up email:', error);
    return fail(error, 'Failed to deliver follow-up email.');
  }
}

export async function loadLeadEmailContextPreview(leadId: string) {
  try {
    await connectDB();
    const lead = await LeadModel.findById(leadId).lean();
    if (!lead) return { success: false, error: 'Lead not found.' };

    const [latestChat, latestCall, emailHumanApprovalRequired, contactConfig] = await Promise.all([
      ChatLogModel.findOne({
        $or: [{ leadId: lead._id }, ...(lead.senderPsid ? [{ senderPsid: lead.senderPsid }] : [])],
      })
        .sort({ updatedAt: -1 })
        .lean(),
      CallLogModel.findOne({ leadId: lead._id }).sort({ createdAt: -1 }).lean(),
      getEmailHumanApprovalRequired(),
      resolveAdvisorContactConfig(isSocialLead(lead) ? 'smm' : 'live'),
    ]);

    const state = inspectLeadCallAndReachabilityState(lead, latestCall, latestChat);
    const resolvedEmail = extractAuthorEmail(latestChat, lead) || lead.email || '';
    const serializedDraft = lead.emailDraft ? serializeDoc(lead.emailDraft) : null;
    if (serializedDraft) {
      if (isLegacyAdvisorPhone(serializedDraft.advisorPhone)) {
        serializedDraft.advisorPhone = contactConfig.advisorPhone;
      }
      if (!serializedDraft.advisorEmail) serializedDraft.advisorEmail = contactConfig.advisorEmail;
      if (serializedDraft.body) {
        serializedDraft.body = stripTrailingEmailSignature(
          serializedDraft.body,
          contactConfig.advisorEmail,
          contactConfig.advisorPhone
        );
      }
    }

    return {
      success: true,
      leadName: getAuthorName(lead),
      phoneNumber: lead.phoneNumber,
      recipientEmail: resolvedEmail,
      bookTopic: lead.bookTopic || '',
      writingStage: lead.writingStage || '',
      state,
      emailHumanApprovalRequired,
      advisorName: contactConfig.advisorName,
      advisorPhone: contactConfig.advisorPhone,
      advisorEmail: contactConfig.advisorEmail,
      ccEmail: contactConfig.ccEmail,
      existingDraft: serializedDraft,
      lastEmailSentAt: lead.lastEmailSentAt ? new Date(lead.lastEmailSentAt).toISOString() : null,
      lastEmailSubject: lead.lastEmailSubject || null,
      emailHistory: Array.isArray(lead.emailHistory) ? serializeDoc(lead.emailHistory) : [],
    };
  } catch (error: unknown) {
    return fail(error, 'Failed to load lead email preview.');
  }
}

export async function dismissLeadEmailDraft(leadId: string) {
  try {
    await connectDB();
    await LeadModel.updateOne({ _id: leadId }, { $set: { 'emailDraft.status': 'dismissed' } });
    return ok();
  } catch (error: unknown) {
    return fail(error, 'Failed to dismiss draft.');
  }
}
