import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import LeadModel from '@/models/Lead';
import ChatLogModel from '@/models/ChatLog';
import { validateLeadContact } from '@/lib/leadValidator';
import { parseScheduleRequest } from '@/lib/dateParser';
import { buildLeadConversationContext } from '@/lib/leadContextBuilder';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { getSessionBrand } from '../sessionBrand';
import { brandFilter } from '@/lib/shared/brandFilter';
import { notifyHumanCallbackLead } from '@/services/lead/humanHandoff.service';
import {
  getCombinedUserHistory,
  hasExplicitPhoneRefusalInChat,
  resolveSessionAdvisorInfo,
} from './toolHelpers';

/**
 * New Live Tool 1: validate_and_save_lead
 */
export const saveLeadInfoTool = tool(
  async ({ fullName, email, phoneNumber, phoneExplicitlyRefused, bookTopic, writingStage, callReason, preferredContactTime }) => {
    try {
      const validation = await validateLeadContact({
        name: fullName || 'Author',
        email: email,
        phone: phoneNumber || '',
      });

      await connectDB();

      const store = activeNewLiveChatSessionStore.getStore();
      const currentSessionId = store?.sessionId;
      const latestUserMessage = store?.latestUserMessage || '';
      const brand = getSessionBrand();
      // Leads never cross brands: the same person on two brand sites is two leads, one per team.
      const sameBrand = brandFilter(brand.key);

      const chatDoc = currentSessionId
        ? await ChatLogModel.findOne({ senderPsid: currentSessionId }).lean()
        : null;

      const combinedUserHistory = getCombinedUserHistory(chatDoc, latestUserMessage);

      // Deterministic check: ONLY treat phone as refused if the visitor ACTUALLY refused phone in chat text!
      // Never let the LLM hallucinate phoneExplicitlyRefused=true when the user merely typed their email first!
      const verifiedPhoneRefused = Boolean(phoneExplicitlyRefused) && hasExplicitPhoneRefusalInChat(combinedUserHistory);
      const hasValidEmailOnly = Boolean(validation.emailValid && validation.cleanEmail && !validation.phoneValid);

      if (!validation.phoneValid && !hasValidEmailOnly) {
        console.warn(`⚠️ [New Live Chat Tool] Contact validation failed:`, validation.errors);
        return JSON.stringify({
          success: false,
          errors: validation.errors,
          message: `A valid 10-digit US phone number is required to complete the author file. Please politely ask the author for their phone number.`,
        });
      }

      const effectiveEmail = validation.emailValid ? validation.cleanEmail : (email?.trim() || undefined);

      // Find existing lead linked to this chat session first, otherwise match by phone or email
      let existingLead: any = null;
      if (chatDoc?.leadId) {
        existingLead = await LeadModel.findById(chatDoc.leadId).lean();
      }
      if (!existingLead) {
        if (validation.phoneValid && validation.cleanPhone) {
          const last10 = validation.cleanPhone.replace(/\D/g, '').slice(-10);
          existingLead = await LeadModel.findOne(
            effectiveEmail
              ? {
                ...sameBrand,
                $or: [
                  { phoneNumber: validation.cleanPhone },
                  { phoneNumber: { $regex: last10 + '$' } },
                  { email: effectiveEmail },
                ],
              }
              : {
                ...sameBrand,
                $or: [
                  { phoneNumber: validation.cleanPhone },
                  { phoneNumber: { $regex: last10 + '$' } },
                ],
              }
          ).lean();
        } else if (effectiveEmail) {
          existingLead = await LeadModel.findOne({ ...sameBrand, email: effectiveEmail }).lean();
        }
      }

      const historyWithoutEmails = combinedUserHistory.replace(
        /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
        ' '
      );
      const explicitCleanName = (fullName || '').trim();
      const firstToken = explicitCleanName.split(/\s+/)[0] || '';
      const nameAppearsOutsideEmail =
        firstToken.length >= 2 &&
        new RegExp(`\\b${firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(historyWithoutEmails);

      const hasNewExplicitName =
        Boolean(explicitCleanName) &&
        explicitCleanName.toLowerCase() !== 'author' &&
        nameAppearsOutsideEmail;
      const names = hasNewExplicitName
        ? explicitCleanName.split(/\s+/)
        : existingLead?.firstName && existingLead.firstName !== 'Author'
          ? [existingLead.firstName, existingLead.lastName || ''].filter(Boolean)
          : ['Author'];

      const firstName = names[0] || 'Author';
      const lastName = names.slice(1).join(' ') || '';
      const resolvedAuthorName = `${firstName} ${lastName}`.trim();

      const existingHasRealPhone =
        existingLead?.phoneNumber &&
        !existingLead.phoneNumber.startsWith('pending') &&
        !existingLead.phoneNumber.startsWith('Not Provided');

      const effectivePhone = validation.phoneValid
        ? (validation.cleanPhone || phoneNumber!.trim())
        : existingHasRealPhone
          ? existingLead.phoneNumber
          : verifiedPhoneRefused
            ? 'Not Provided (Email Only)'
            : 'pending_phone';

      const defaultNote = verifiedPhoneRefused
        ? 'Email-only lead (visitor declined sharing phone in live chat)'
        : validation.phoneValid
          ? 'Captured during website live chat'
          : 'Email captured during live chat (awaiting phone number)';

      const messagesForContext = [...(chatDoc?.messages || [])];
      if (
        latestUserMessage &&
        (!messagesForContext.length || messagesForContext[messagesForContext.length - 1]?.content !== latestUserMessage)
      ) {
        messagesForContext.push({ role: 'user', content: latestUserMessage, timestamp: new Date() } as any);
      }

      const { advisorName: sessionAdvisorName } = await resolveSessionAdvisorInfo(chatDoc);

      // Isolate context when a brand-new chat session updates an older lead with a different author name or book topic
      const isNewUnlinkedSession = !chatDoc?.leadId || String(chatDoc.leadId) !== String(existingLead?._id || '');
      const authorChanged =
        Boolean(existingLead?.firstName) &&
        existingLead.firstName.toLowerCase() !== 'author' &&
        hasNewExplicitName &&
        existingLead.firstName.toLowerCase() !== firstName.toLowerCase();
      const topicChanged =
        Boolean(bookTopic?.trim()) &&
        Boolean(existingLead?.bookTopic?.trim()) &&
        !/^(not specified|unknown|book project)$/i.test(existingLead.bookTopic.trim()) &&
        existingLead.bookTopic.trim().toLowerCase() !== bookTopic!.trim().toLowerCase();
      const shouldReplaceOldNotes = isNewUnlinkedSession && (authorChanged || topicChanged);

      const fullConversationContext = buildLeadConversationContext({
        messages: messagesForContext,
        authorName: resolvedAuthorName,
        objectiveNote: callReason || defaultNote,
        existingContext: existingLead?.context,
        advisorName: sessionAdvisorName,
        replaceExistingNote: shouldReplaceOldNotes,
      });

      const upsertFilter = existingLead?._id
        ? { _id: existingLead._id }
        : validation.phoneValid
          ? { ...sameBrand, phoneNumber: effectivePhone }
          : { ...sameBrand, email: effectiveEmail };

      let resolvedPreferredTimeIso: string | undefined = undefined;
      let resolvedPreferredTimezone: string | undefined = undefined;
      if (preferredContactTime) {
        try {
          const parsedSchedule = await parseScheduleRequest(preferredContactTime, effectivePhone);
          if (parsedSchedule?.scheduledIso) {
            resolvedPreferredTimeIso = parsedSchedule.scheduledIso;
            resolvedPreferredTimezone = parsedSchedule.resolvedTimezone;
          } else {
            resolvedPreferredTimeIso = preferredContactTime;
          }
        } catch (parseErr: any) {
          console.warn('⚠️ [New Live Chat Tool] Failed to parse preferred contact time with Gemini:', parseErr.message);
          resolvedPreferredTimeIso = preferredContactTime;
        }
      }

      const updatedLead = await LeadModel.findOneAndUpdate(
        upsertFilter,
        {
          $set: {
            firstName,
            lastName,
            ...(effectiveEmail ? { email: effectiveEmail } : {}),
            phoneNumber: effectivePhone,
            bookTopic: bookTopic || existingLead?.bookTopic || 'Not specified',
            writingStage: (writingStage || existingLead?.writingStage || 'idea').toLowerCase().replace(/\s+/g, '_'),
            context: fullConversationContext,
            ...(resolvedPreferredTimeIso ? { preferredCallbackTime: resolvedPreferredTimeIso } : {}),
            ...(resolvedPreferredTimezone ? { preferredTimezone: resolvedPreferredTimezone } : {}),
            status: existingLead?.status || 'new',
            ...(verifiedPhoneRefused && !validation.phoneValid ? { callStatus: 'email_only' } : {}),
            leadSource: brand.chat.leadSource,
            brand: brand.key,
          },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );

      if (currentSessionId && updatedLead) {
        await ChatLogModel.findOneAndUpdate(
          { senderPsid: currentSessionId },
          { $set: { leadId: updatedLead._id } }
        );
      }

      // Lead-only brands: a person from the team calls back, so tell them now (no AI call is queued).
      const leadOnly = brand.chat.mode === 'lead_only';
      if (leadOnly && updatedLead) {
        await notifyHumanCallbackLead({
          leadId: updatedLead._id.toString(),
          brand: brand.key,
          fullName: resolvedAuthorName,
          phone: updatedLead.phoneNumber,
          email: updatedLead.email,
          bookTopic: updatedLead.bookTopic,
          preferredTime: preferredContactTime,
          chatSessionId: currentSessionId,
        }).catch((err) => console.warn('⚠️ [New Live Chat Tool] Human hand-off notice failed:', err?.message));
      }

      // Case A: Visitor only typed their email so far and did NOT refuse sharing a phone number!
      if (hasValidEmailOnly && !existingHasRealPhone && !verifiedPhoneRefused) {
        console.log(`📧 [New Live Chat Tool] Partial email saved (${effectiveEmail}); prompting agent to ask for phone number.`);
        return JSON.stringify({
          success: true,
          leadId: updatedLead._id.toString(),
          emailSaved: true,
          phoneStillMissing: true,
          email: effectiveEmail,
          message:
            'Email address saved! CRITICAL INSTRUCTION: Phone number is STILL MISSING and the visitor did NOT refuse sharing a phone number—they only typed their email first! NEVER say "Since you prefer to keep things in writing" and NEVER offer to send publishing plans over email! Thank them for their email and ask directly for their best phone number (and their full name if they have not explicitly shared their name yet) so you can connect with them directly!',
        });
      }

      console.log(`✅ [New Live Chat Tool] Lead saved/updated with full chat context: ${updatedLead._id} (emailOnly=${verifiedPhoneRefused})`);

      return JSON.stringify({
        success: true,
        leadId: updatedLead._id.toString(),
        emailOnly: verifiedPhoneRefused && !validation.phoneValid,
        fullName: resolvedAuthorName,
        phone: effectivePhone,
        email: effectiveEmail || existingLead?.email || 'Not provided',
        message:
          verifiedPhoneRefused && !validation.phoneValid
            ? 'Email-only lead saved in CRM because visitor explicitly refused sharing a phone number. Do NOT trigger a phone call unless a phone number is later shared.'
            : leadOnly
              ? 'Lead saved in CRM and the team has been notified. Tell the author in your own words that one of our publishing specialists will give them a call (at their preferred time if they gave one). Never say you are calling them yourself.'
              : 'Lead contact info and full conversation history validated and securely saved in CRM.',
      });
    } catch (error: any) {
      console.error('❌ [New Live Chat Tool] Error in saveLeadInfoTool:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'validate_and_save_lead',
    description: 'Validates and saves author contact details to MongoDB CRM. Pass phoneNumber whenever provided; pass phoneExplicitlyRefused: true ONLY if the visitor explicitly wrote that they refuse sharing a phone number (never set phoneExplicitlyRefused: true just because they typed an email address first!).',
    schema: z.object({
      phoneNumber: z.string().optional().describe('Valid 10-digit US phone number (e.g. +1 404-555-0199 or 4045550199).'),
      phoneExplicitlyRefused: z.boolean().optional().describe('Set to true ONLY if the visitor explicitly wrote that they refuse sharing their phone number.'),
      fullName: z.string().optional().describe('Explicit full name stated by the author (never guess from email prefix)'),
      email: z.string().optional().describe('Email address of the author'),
      bookTopic: z.string().optional().describe('Genre, topic, or title of the book'),
      writingStage: z.string().optional().describe('Manuscript stage (idea, in_progress, completed)'),
      callReason: z.string().optional().describe('Brief reason or focus topic for the discussion'),
      preferredContactTime: z.string().optional().describe('Preferred callback time if specified'),
    }),
  }
);

