import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { validatePhone } from '@/lib/leadValidator';
import { parseScheduleRequest } from '@/lib/dateParser';
import { getActiveChatToCallCredentials } from '@/actions/chatToCallConfig.actions';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { dispatchInngestFollowUpSchedule, recordFollowUpScheduled } from '@/lib/followUpHistory';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { resolvePhoneFromChatOrLead, resolveSessionAdvisorInfo } from './toolHelpers';
import { refuseToolForBrand } from '../sessionBrand';

/**
 * Normalizes regional US timezone phrasing (e.g. "Western time" -> "PST") to standard abbreviations.
 */
function normalizeExplicitTimezone(timezone?: string): string {
  const raw = (timezone || '').trim();
  if (!raw) return '';
  if (/\b(western|pacific|pst|pdt|pt)\b/i.test(raw)) return 'PST';
  if (/\b(mountain|mst|mdt|mt)\b/i.test(raw)) return 'MST';
  if (/\b(central|cst|cdt|ct)\b/i.test(raw)) return 'CST';
  if (/\b(eastern|est|edt|et)\b/i.test(raw)) return 'EST';
  return raw;
}

/**
 * New Live Tool 4: schedule_new_followup_call
 */
export const scheduleFollowupCallTool = tool(
  async ({ phoneNumber, fullName, preferredDayTime, timezone, notes }) => {
    const refused = refuseToolForBrand('scheduleCall', 'schedule_new_followup_call');
    if (refused) return refused;
    try {
      const currentSessionId = activeNewLiveChatSessionStore.getStore()?.sessionId;
      await connectDB();
      const chatDoc = currentSessionId ? await ChatLogModel.findOne({ senderPsid: currentSessionId }).lean() : null;

      let resolvedPhone = await resolvePhoneFromChatOrLead(phoneNumber, chatDoc);

      if (!resolvedPhone) {
        return JSON.stringify({
          success: false,
          missingPhoneNumber: true,
          message:
            'BLOCKED: You cannot schedule a call without a phone number! Ask the author directly for their best phone number so you can schedule the callback.',
        });
      }

      // Canonical E.164 normalization & deduplication
      const phoneValidation = validatePhone(resolvedPhone);
      if (phoneValidation.isValid && phoneValidation.cleanPhone) {
        resolvedPhone = phoneValidation.cleanPhone;
      }
      const last10Digits = resolvedPhone.replace(/\D/g, '').slice(-10);

      // Match existing lead by linked ID, canonical phone, or last 10 digits suffix
      let existingLead: any = null;
      if (chatDoc?.leadId) {
        existingLead = await LeadModel.findById(chatDoc.leadId).lean();
      }
      if (!existingLead && last10Digits.length === 10) {
        existingLead = await LeadModel.findOne({
          $or: [
            { phoneNumber: resolvedPhone },
            { phoneNumber: { $regex: last10Digits + '$' } },
          ],
        }).lean();
      }

      const normalizedExplicitTz = normalizeExplicitTimezone(timezone);
      const basePreferred = preferredDayTime || 'tomorrow';
      const parsed = await parseScheduleRequest(basePreferred, resolvedPhone, normalizedExplicitTz || undefined);
      const scheduledFor = parsed?.scheduledIso ? new Date(parsed.scheduledIso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
      const delayMinutes = parsed?.isRelative && parsed.delayMinutes && parsed.delayMinutes > 0
        ? parsed.delayMinutes
        : undefined;

      console.log(`📅 [New Live Chat Tool] Scheduling follow-up call for ${resolvedPhone} at ${scheduledFor.toISOString()} (delayMinutes=${delayMinutes ?? 'none'})`);

      const liveCreds = await getActiveChatToCallCredentials('live');
      const { advisorName: sessionAdvisorName, sessionMeta } = await resolveSessionAdvisorInfo(chatDoc);
      const agentId = sessionMeta.voiceAgentId || liveCreds.agentId;
      const agentPhoneNumberId = sessionMeta.outboundPhoneNumberId || liveCreds.agentPhoneNumberId;

      const scheduleToken = `sched_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const names = (fullName || 'Author').trim().split(' ');
      const resolvedAuthorName = `${names[0] || 'Author'} ${names.slice(1).join(' ')}`.trim();

      const scheduledNote = `Scheduled callback for ${parsed?.humanSummary || preferredDayTime}${notes ? ` (${notes})` : ''}`;
      const fullScheduledContext = buildLeadConversationContext({
        messages: chatDoc?.messages || [],
        authorName: resolvedAuthorName,
        objectiveNote: scheduledNote,
        existingContext: existingLead?.context,
        advisorName: sessionAdvisorName,
      });

      const upsertFilter = existingLead?._id
        ? { _id: existingLead._id }
        : { phoneNumber: resolvedPhone };

      const savedTimezone =
        normalizedExplicitTz || parsed?.resolvedTimezone || existingLead?.preferredTimezone || 'EST';

      const leadDoc = await LeadModel.findOneAndUpdate(
        upsertFilter,
        {
          $set: {
            firstName: names[0] || existingLead?.firstName || 'Author',
            lastName: names.slice(1).join(' ') || existingLead?.lastName || '',
            phoneNumber: resolvedPhone, // Normalize to canonical E.164
            activeScheduleToken: scheduleToken,
            preferredCallbackTime: scheduledFor.toISOString(),
            preferredTimezone: savedTimezone,
            followUpStatus: 'scheduled',
            followUpNotes: scheduledNote,
            context: fullScheduledContext,
            status: 'scheduled',
            callStatus: 'scheduled',
            callErrorReason: null,
            leadSource: existingLead?.leadSource || 'Website Live Chat (New Flow)',
            ...(delayMinutes !== undefined ? { callDelayMinutes: delayMinutes } : {}),
          },
          ...(delayMinutes === undefined ? { $unset: { callDelayMinutes: '' } } : {}),
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );

      if (currentSessionId && leadDoc) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          { $set: { leadId: leadDoc._id } }
        );
      }

      if (leadDoc?._id) {
        await recordFollowUpScheduled({
          leadId: leadDoc._id.toString(),
          scheduleToken,
          scheduledFor: scheduledFor.toISOString(),
          delayMinutes,
          requestedTimeText: parsed?.humanSummary || preferredDayTime,
          triggerSource: 'chat_to_call_live_web',
        });

        const { createSystemNotification } = await import('@/lib/notifications');
        await createSystemNotification({
          type: 'call_scheduled',
          severity: 'info',
          title: `Call Scheduled — ${resolvedAuthorName}`,
          message: `Callback booked for ${parsed?.humanSummary || preferredDayTime} (${resolvedPhone}).`,
          leadId: leadDoc._id.toString(),
          chatId: chatDoc?._id ? String(chatDoc._id) : undefined,
          scheduleToken,
          linkUrl: `/leads/${leadDoc._id}`,
          metadata: {
            phoneNumber: resolvedPhone,
            scheduledFor: scheduledFor.toISOString(),
            timezone: savedTimezone,
          },
          dedupeKey: `call_sched_${scheduleToken}`,
        }).catch(() => null);

        // Prepare (or auto-send if human approval is switched OFF) call-scheduled context email when email exists
        try {
          const hasEmail = Boolean(leadDoc.email && leadDoc.email.includes('@')) ||
            Boolean((chatDoc as any)?.followUpEmailDraft?.recipientEmail) ||
            Boolean((chatDoc as any)?.rawWebhookPayload?.visitor?.email);
          if (hasEmail) {
            const { generateLeadContextEmailDraft } = await import('@/services/chat/chatFollowUpEmail.service');
            await generateLeadContextEmailDraft(leadDoc._id.toString(), {
              mode: 'call_scheduled',
              triggerSource: 'chat_trigger',
              autoDispatchIfAllowed: true,
            });
          }
        } catch (emailPrepErr: any) {
          console.warn('⚠️ [New Live Chat Tool] Non-blocking context email prep skipped:', emailPrepErr.message);
        }
      }

      const userTranscriptText = (chatDoc?.messages || [])
        .filter((m: any) => m.role === 'user')
        .map((m: any) => m.content || '')
        .join(' ');
      const combinedNotes = `${notes || ''} ${userTranscriptText}`
        .toLowerCase()
        .replace(/marketing\s+and\s+publishing\s+house(\s+llc)?/g, '');
      const isHumanConsultation = /\b(worldwide distribution|global distribution|bookstores?|shelf)\b/i.test(combinedNotes);

      if (isHumanConsultation) {
        const humanContext = buildLeadConversationContext({
          messages: chatDoc?.messages || [],
          authorName: resolvedAuthorName,
          objectiveNote: `Scheduled HUMAN consultation with Senior Marketing & Distribution Consultant for ${parsed?.humanSummary || preferredDayTime}. Requirements: ${notes || 'Worldwide Bookstore Distribution'}`,
          existingContext: existingLead?.context,
          advisorName: sessionAdvisorName,
        });

        await LeadModel.updateOne(
          { _id: leadDoc._id },
          {
            $set: {
              callType: 'manual',
              status: 'scheduled_human',
              callStatus: 'human_scheduled',
              preferredTimezone: savedTimezone,
              context: humanContext,
            },
          }
        );
        console.log(`👤 [New Live Chat Tool] Lead ${leadDoc._id} scheduled for HUMAN consultation (no automated Inngest dialer).`);
        return JSON.stringify({
          success: true,
          scheduledFor: scheduledFor.toISOString(),
          humanConfirmation: parsed?.humanSummary || `${preferredDayTime} (${timezone || 'EST'})`,
          message: `Personal consultation with our Senior Marketing & Distribution Consultant successfully scheduled for ${parsed?.humanSummary || preferredDayTime} at ${resolvedPhone}. Confirm warmly: "You are all set, ${resolvedAuthorName}! I have shared your book details with our Senior Marketing & Distribution Consultant and scheduled your personal callback for ${parsed?.humanSummary || preferredDayTime} at ${resolvedPhone}. They will reach out to you directly then!"`,
        });
      }

      let eventId = 'scheduled_lead_callback';
      if (leadDoc?._id) {
        const dispatched = await dispatchInngestFollowUpSchedule({
          leadId: leadDoc._id.toString(),
          sessionId: currentSessionId,
          phoneNumber: resolvedPhone,
          fullName: fullName || `${leadDoc.firstName || ''} ${leadDoc.lastName || ''}`.trim() || 'Author',
          scheduledFor: scheduledFor.toISOString(),
          delayMinutes,
          scheduleToken,
          userRequestedTime: parsed?.humanSummary || preferredDayTime,
          agentId,
          agentPhoneNumberId,
          triggerSource: 'chat_to_call_live_web',
        });
        if (dispatched.eventId) {
          eventId = dispatched.eventId;
          console.log(`⏰ [New Live Chat Tool] Dispatched calls/schedule-chat-followup for Lead ${leadDoc._id} (Token: ${scheduleToken})`);
        }
      }

      return JSON.stringify({
        success: true,
        scheduledFor: scheduledFor.toISOString(),
        delayMinutes,
        scheduleToken,
        humanConfirmation: parsed?.humanSummary || `${preferredDayTime} (${timezone || 'EST'})`,
        eventId,
        message: `Call successfully scheduled for ${parsed?.humanSummary || preferredDayTime}. Confirm calmly: "You are all set - I have scheduled your call for ${parsed?.humanSummary || preferredDayTime} at ${resolvedPhone}."`,
      });
    } catch (error: any) {
      console.error('❌ [New Live Chat Tool] Error scheduling follow-up call:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'schedule_new_followup_call',
    description:
      'Schedules an automated follow-up outbound phone call via Inngest whenever the author asks for a call at a future time OR relative delay (e.g. "in 2 minutes", "in 5 minutes", "in 10 minutes", "tomorrow at 3 PM").',
    schema: z.object({
      phoneNumber: z.string().describe('Author phone number'),
      fullName: z.string().optional().describe('Author name'),
      preferredDayTime: z
        .string()
        .describe('Exact day/time or relative delay requested by the author (e.g. "in 2 minutes", "in 5 minutes", "in 10 minutes", "tomorrow at 3 PM")'),
      timezone: z.string().optional().describe('Author timezone (e.g. EST, CST, PST)'),
      notes: z.string().optional().describe('Notes on book status or topics to discuss'),
    }),
  }
);

