import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { sendProposalEmailDirect } from '@/lib/sendProposalEmail';
import {
  getEmailHumanApprovalRequired,
  inspectLeadCallAndReachabilityState,
} from '@/services/chat/chatFollowUpEmail.service';
import { activeNewLiveChatSessionStore } from '../contextStore';
import { refuseToolForBrand } from '../sessionBrand';
import {
  getCombinedUserHistory,
  hasExplicitPhoneRefusalInChat,
  resolveSessionAdvisorInfo,
} from './toolHelpers';

/**
 * New Live Tool 2: send_new_live_proposal_email
 */
export const sendProposalEmailTool = tool(
  async ({ to, recipientName, subject, selectedPlan, customNotes }) => {
    const refused = refuseToolForBrand('proposalEmail', 'send_new_live_proposal_email');
    if (refused) return refused;
    try {
      const cleanEmail = (to || '').trim();
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return JSON.stringify({
          success: false,
          error: 'INVALID_EMAIL',
          message: `"${to}" is not a complete email address (missing domain like @gmail.com). You MUST ask the author politely for their complete email address so you can dispatch their proposal. DO NOT claim or pretend that the proposal has been sent!`,
        });
      }

      // Guard: Block premature email proposal if visitor only typed their email during contact capture without asking for email or refusing phone!
      await connectDB();
      const store = activeNewLiveChatSessionStore.getStore();
      if (store?.dryRunDisableExternalCalls) {
        console.log(`🧪 [DryRun] Captured send_new_live_proposal_email to ${cleanEmail} — skipped real SMTP dispatch.`);
        return JSON.stringify({
          success: true,
          dryRun: true,
          message: 'DRY RUN: Proposal email captured for E2E testing.',
        });
      }
      const currentSessionId = store?.sessionId;
      const latestUserMessage = store?.latestUserMessage || '';
      const chatDoc = currentSessionId
        ? await ChatLogModel.findOne({ senderPsid: currentSessionId }).lean()
        : null;
      const combinedUserHistory = getCombinedUserHistory(chatDoc, latestUserMessage);

      const approvalRequired = await getEmailHumanApprovalRequired();
      const userRequestedEmailProposal =
        hasExplicitPhoneRefusalInChat(combinedUserHistory) ||
        /\b(email me|send .* email|send (?:it |them |plans |details )?(?:to|over|on)|proposal|written quote)\b/i.test(
          combinedUserHistory
        );

      if (approvalRequired && !userRequestedEmailProposal) {
        console.warn(`🛡️ [New Live Chat Guard] Blocked unprompted send_new_live_proposal_email to ${cleanEmail} — phone number should be requested first!`);
        return JSON.stringify({
          success: false,
          message:
            'DO NOT send or offer an email proposal! The visitor only typed their email address during contact capture—they did NOT ask for an email proposal and did NOT refuse sharing a phone number. Thank them for saving their email and ask directly for their full name (if unknown) and best phone number so you can connect with them directly!',
        });
      }

      console.log(`📧 [New Live Chat Tool] Dispatching executive proposal email to ${cleanEmail} (Plan: ${selectedPlan || 'global'})`);

      const { advisorName, sessionMeta, runtimeConfig } = await resolveSessionAdvisorInfo(chatDoc);

      const planDisplay = (selectedPlan || 'Global').charAt(0).toUpperCase() + (selectedPlan || 'Global').slice(1);
      const cleanSubject = subject || `Your ${planDisplay} Publishing Proposal — Marketing And Publishing House`;

      const normalizedPlan = (selectedPlan || 'global').toLowerCase().trim() as any;

      const rawLivePhone = sessionMeta.outboundPhoneNumber || runtimeConfig?.outboundPhoneNumber || '+14704878977';
      const phoneDigits = rawLivePhone.replace(/\D/g, '').slice(-10);
      const formattedLivePhone =
        phoneDigits.length === 10
          ? `(${phoneDigits.slice(0, 3)}) ${phoneDigits.slice(3, 6)}-${phoneDigits.slice(6)}`
          : rawLivePhone;

      const emailResult = await sendProposalEmailDirect({
        to: cleanEmail,
        recipientName: recipientName || 'Author',
        subject: cleanSubject,
        plan: normalizedPlan,
        advisorName,
        customNotes,
        channel: 'live',
        phone: formattedLivePhone,
      });

      if (emailResult.success && (chatDoc as any)?.leadId) {
        try {
          const leadDoc = await LeadModel.findById((chatDoc as any).leadId);
          if (leadDoc) {
            const state = inspectLeadCallAndReachabilityState(leadDoc, undefined, chatDoc);
            const now = new Date();
            const setFields: Record<string, any> = {
              lastEmailSentAt: now,
              lastEmailSubject: cleanSubject,
              lastEmailScenario: state.detectedScenario,
            };
            if (!leadDoc.email || !leadDoc.email.includes('@')) {
              setFields.email = cleanEmail;
            }
            await LeadModel.updateOne(
              { _id: leadDoc._id },
              {
                $set: setFields,
                $push: {
                  emailHistory: {
                    $each: [
                      {
                        recipientEmail: cleanEmail,
                        recipientName: recipientName || `${leadDoc.firstName || ''} ${leadDoc.lastName || ''}`.trim() || 'Author',
                        subject: cleanSubject,
                        body: `[Publishing Proposal Email — ${planDisplay} Plan]${customNotes ? `\n\nNotes: ${customNotes}` : ''}`,
                        advisorName,
                        advisorPhone: formattedLivePhone,
                        scenario: state.detectedScenario,
                        callScheduledState: state.callScheduledState,
                        scheduledTimeText: state.scheduledTimeText,
                        sentBy: 'alex_auto',
                        sentAt: now,
                      },
                    ],
                    $position: 0,
                  },
                },
              }
            );
          }
        } catch {}
      }

      return JSON.stringify({
        success: emailResult.success,
        message: emailResult.success
          ? `Official publishing proposal email successfully sent to ${cleanEmail}.`
          : `Email delivery failed: ${emailResult.error}`,
      });
    } catch (error: any) {
      console.error('❌ [New Live Chat Tool] Error sending email:', error.message);
      return JSON.stringify({ success: false, error: error.message });
    }
  },
  {
    name: 'send_new_live_proposal_email',
    description: 'PASSIVE TOOL ONLY: Dispatches the official branded executive proposal email (containing 6-step roadmap, selected plan deliverables, 100% royalties assurances, and direct contact) ONLY when the visitor EXPLICITLY asks to receive the proposal via email (e.g. "email me", "send it to my email"). The advisor must NEVER proactively suggest or offer this tool! Requires a valid complete recipient email address.',
    schema: z.object({
      to: z.string().describe('Complete recipient email address (e.g. author@gmail.com)'),
      recipientName: z.string().optional().describe('Name of the author'),
      subject: z.string().optional().describe('Email subject line'),
      selectedPlan: z.enum(['global', 'nationwide', 'kickstarter', 'all']).optional().describe('Specific publishing plan requested (e.g. "global", "nationwide", "kickstarter", or "all")'),
      customNotes: z.string().optional().describe('Additional notes or custom plan details discussed'),
    }),
  }
);

