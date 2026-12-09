import { inngest } from "../client";
import connectDB from "@/lib/mongodb";
import Lead from "@/models/Lead";
import CallLog from "@/models/CallLog";
import { triggerOutboundCall } from "@/lib/elevenlabs";
import {
  buildLeadConversationContext,
  formatAgentNotesBlock,
  parseExistingLeadContext,
} from "@/lib/leadContextBuilder";
import { updateFollowUpHistoryEntry } from "@/lib/followUpHistory";
import { isWebsiteLiveLead } from "@/lib/callGreetingBuilder";
import { isHandedOff } from "@/services/handoff/salesHandoff.service";
import {
  buildBillingCallbackGreeting,
  clearBillingResume,
  getBillingDynamicVars,
  type BillingStatus,
} from "@/services/billing/billingState.service";
import {
  getChannelPricingVars,
  recordInngestDialFailure,
  recordInngestDialSuccess,
  resolveCallAdvisorName,
  resolveCallCredentials,
} from "./callWorkerHelpers";

interface ScheduleEventData {
  leadId: string;
  sessionId: string;
  scheduledFor?: string;
  delayMinutes?: number;
  scheduleToken?: string;
  userRequestedTime?: string;
  agentId?: string;
  agentPhoneNumberId?: string;
  triggerSource?: string;
}

async function markScheduleSkipped(leadId: string, scheduleToken: string | undefined, runId: string, reason: string) {
  await updateFollowUpHistoryEntry({
    leadId,
    scheduleToken,
    inngestRunId: runId,
    status: "skipped",
    errorReason: reason,
    outcomeSummary: reason,
    executedAt: new Date(),
    completedAt: new Date(),
  }).catch(() => null);
}

async function verifyScheduledLeadGuards(params: {
  data: ScheduleEventData;
  parsedTargetMs: number;
  eventTs: number;
  runId: string;
}) {
  const { data, parsedTargetMs, eventTs, runId } = params;
  const { leadId, scheduleToken, delayMinutes, triggerSource } = data;
  await connectDB();

  const currentLead = await Lead.findById(leadId);
  if (!currentLead) throw new Error(`Lead ${leadId} not found`);

  const isManual = Boolean(triggerSource?.includes("manual"));
  const isDead = String(currentLead.leadStanding || "open").toLowerCase() === "dead";
  const needsStayOpenApproval = Boolean((currentLead as any).stayOpenApprovalRequired);
  const withSales = isHandedOff(currentLead);

  if ((isDead || needsStayOpenApproval || withSales) && !isManual) {
    const reason = isDead
      ? "Lead is marked Dead — automated follow-up call skipped"
      : withSales
        ? "Lead is with the sales team (Sales Queue) — the bot no longer calls it"
        : "Lead has reached 5 failed attempts and requires human approval to stay Open";
    await markScheduleSkipped(leadId, scheduleToken, runId, reason);
    await Lead.updateOne({ _id: leadId }, { $unset: { activeScheduleToken: "" } }).catch(() => null);
    return null;
  }

  if (!Number.isNaN(parsedTargetMs) && Date.now() - parsedTargetMs > 15 * 60 * 1000 && !isManual) {
    const overdueMins = Math.round((Date.now() - parsedTargetMs) / 60000);
    const reason = `Missed scheduled window (${overdueMins}m overdue) — moved to review (auto-dial disabled)`;
    await markScheduleSkipped(leadId, scheduleToken, runId, reason);
    await Lead.updateOne(
      { _id: leadId },
      { $set: { callStatus: "overdue", followUpStatus: "overdue_needs_review" }, $unset: { activeScheduleToken: "" } }
    ).catch(() => null);
    return null;
  }

  if (scheduleToken && currentLead.activeScheduleToken && currentLead.activeScheduleToken !== scheduleToken) {
    await markScheduleSkipped(leadId, scheduleToken, runId, `Schedule ${scheduleToken} superseded by ${currentLead.activeScheduleToken}`);
    return null;
  }

  const isIntentionalShortCallback =
    (delayMinutes !== undefined && delayMinutes < 15) ||
    (!Number.isNaN(parsedTargetMs) && parsedTargetMs - eventTs < 20 * 60 * 1000) ||
    Boolean(triggerSource?.includes("hangup")) ||
    Boolean(triggerSource?.includes("recovery"));

  if (
    !isIntentionalShortCallback &&
    currentLead.lastCalledAt &&
    Date.now() - new Date(currentLead.lastCalledAt).getTime() < 15 * 60 * 1000
  ) {
    await markScheduleSkipped(leadId, scheduleToken, runId, `Lead was already called within the last 15 minutes (${currentLead.lastCalledAt})`);
    return null;
  }

  if (["in_progress", "ringing", "initiating"].includes(currentLead.callStatus)) {
    await markScheduleSkipped(leadId, scheduleToken, runId, `Skipped because lead callStatus is already "${currentLead.callStatus}"`);
    return null;
  }

  return currentLead;
}

export const scheduleChatFollowupCall = inngest.createFunction(
  {
    id: "schedule-chat-followup-call",
    triggers: [{ event: "calls/schedule-chat-followup" }],
    cancelOn: [
      { event: "calls/cancel-scheduled", match: "data.leadId" },
      { event: "calls/immediate-call-triggered", match: "data.leadId" },
    ],
  },
  async ({ event, step, runId }) => {
    const data = event.data as ScheduleEventData;
    const { leadId, sessionId, scheduledFor, delayMinutes, scheduleToken, userRequestedTime, agentId, agentPhoneNumberId, triggerSource } = data;

    if (!leadId) return { success: false, message: "Aborted: leadId is required" };

    const parsedTargetMs = scheduledFor ? new Date(scheduledFor).getTime() : NaN;
    if (!Number.isNaN(parsedTargetMs) && parsedTargetMs > Date.now() + 1000) {
      await step.sleepUntil("wait-until-scheduled-time", new Date(parsedTargetMs));
    } else if (delayMinutes && delayMinutes > 0 && Number.isNaN(parsedTargetMs)) {
      await step.sleep("wait-for-delay", `${delayMinutes}m`);
    }

    await connectDB();
    const lead = await step.run("verify-lead-before-dialing", () =>
      verifyScheduledLeadGuards({
        data,
        parsedTargetMs,
        eventTs: typeof event.ts === "number" ? event.ts : Date.now(),
        runId,
      })
    );

    if (!lead) {
      return { message: "Call was aborted: lead already connected or call status changed." };
    }

    const isLiveFromEventOrLead = Boolean(triggerSource?.includes("live")) || isWebsiteLiveLead({ lead });
    const aggregated = await step.run("compile-full-chat-context", async () => {
      const { aggregateChatContext } = await import("@/lib/chatToCall");
      return aggregateChatContext(sessionId, {
        leadId: lead._id.toString(),
        channel: isLiveFromEventOrLead ? "live" : undefined,
        author_name: `${lead.firstName || ""} ${lead.lastName || ""}`.trim(),
        author_phone: lead.phoneNumber,
        author_email: lead.email,
        book_topic: lead.bookTopic,
        writing_stage: lead.writingStage,
      });
    });

    const isLive = isLiveFromEventOrLead || Boolean(aggregated.isLiveChannel);
    const { existingTranscript } = parseExistingLeadContext(lead.context);
    const fallbackAdvisor = isLive ? "Alex" : "Emma";

    const context = aggregated.context || {
      author_name: lead.firstName || "Author",
      author_phone: lead.phoneNumber,
      author_email: lead.email || "Not provided",
      book_topic: lead.bookTopic || "Book project",
      writing_stage: lead.writingStage || "In progress",
      chat_summary: `Author scheduled follow-up for: ${userRequestedTime || "Later"}.`,
      recommended_package: isLive ? "Nationwide Publishing Plan ($999)" : "Nationwide Publishing Plan ($399)",
      lead_source: isLive ? "Website Live Chat (PPC)" : "Chat-to-Call Scheduled Follow-up",
      last_user_message: `Scheduled callback requested: ${userRequestedTime || "As discussed"}`,
      full_chat_transcript:
        existingTranscript ||
        `Author: Requested follow-up call.\n${fallbackAdvisor}: Scheduled callback for ${userRequestedTime || "as requested"}.`,
      chat_history: existingTranscript || "",
      opening_greeting: `Hi ${lead.firstName || "there"}! It's ${fallbackAdvisor} from Marketing & Publishing House calling you back for our scheduled call like we arranged. How are you doing today?`,
      chat_pricing_continuity_note: "",
      discount_given_in_chat: "false",
      quoted_plan_price: "",
      quoted_plan_name: "",
    };

    return step.run("trigger-scheduled-elevenlabs-call", async () => {
      await connectDB();
      const executedAt = new Date();
      const [newLog, scheduledAdvisorName, recentCallLogs, creds] = await Promise.all([
        CallLog.create({
          leadId: lead._id,
          sessionId: sessionId || undefined,
          scheduleToken: scheduleToken || undefined,
          scheduledFor: scheduledFor || undefined,
          triggerSource: triggerSource || "inngest_scheduled_followup",
          callStatus: "initiating",
          confirmedPhone: lead.phoneNumber,
          confirmedEmail: lead.email,
          bookTopic: context.book_topic,
          writingStage: context.writing_stage,
          servicesDiscussed: context.recommended_package,
          callSummary: `Scheduled follow-up call triggered via Inngest. ${context.chat_summary}`,
        }),
        resolveCallAdvisorName(isLive),
        CallLog.find({ leadId: lead._id }).sort({ createdAt: -1 }).limit(3).lean(),
        resolveCallCredentials(isLive, agentId, agentPhoneNumberId),
      ]);

      const isCallbackFromBusy = lead.lastCallOutcome === "busy_hangup" || Boolean(lead.preferredCallbackTime);
      const cleanReason = lead.context?.toLowerCase().includes("meeting")
        ? "your meeting"
        : lead.context?.toLowerCase().includes("driving")
          ? "driving"
          : lead.context?.toLowerCase().includes("lunch")
            ? "lunch"
            : "what you were doing";
      const isCallbackFromHangup =
        lead.lastCallOutcome === "customer_hangup" || Boolean(triggerSource?.includes("hangup"));

      const dynamicGreeting = isCallbackFromHangup
        ? `Hi ${context.author_name}! It's ${scheduledAdvisorName} from Marketing & Publishing House. It seems like our line got disconnected a moment ago, so I wanted to quickly follow up with you. Can you hear me okay?`
        : isCallbackFromBusy
          ? `Hi ${context.author_name}! It's ${scheduledAdvisorName} from Marketing & Publishing House calling you back as promised! Did you finish ${cleanReason}, or is now a better time to chat?`
          : `Hi ${context.author_name}! It's ${scheduledAdvisorName} from Marketing & Publishing House calling you back for our scheduled call like we arranged. How are you doing today?`;

      const recentContext = isCallbackFromHangup
        ? "Earlier call: Line disconnected or customer hung up. Advisor automatically followed up within 1 minute."
        : isCallbackFromBusy
          ? `Earlier call: User was busy (${cleanReason}) and requested a callback for ${userRequestedTime || lead.preferredCallbackTime || "now"}. Advisor scheduled and dialed this callback.`
          : "Scheduled outbound callback from online chat session.";

      const billingVars = await getBillingDynamicVars(lead, true);
      const isBillingCallback = Boolean(triggerSource?.includes("billing_callback")) && billingVars.billing_state !== "none";
      const openingGreeting = isBillingCallback
        ? buildBillingCallbackGreeting(
            billingVars.billing_state as BillingStatus,
            context.author_name,
            scheduledAdvisorName
          )
        : dynamicGreeting;

      const scheduledAgentNotesBlock = formatAgentNotesBlock((lead as any).agentNotes);
      const rawScheduledCallContext = buildLeadConversationContext({
        messages: aggregated.chatLog?.messages || [],
        authorName: context.author_name,
        objectiveNote: `Scheduled follow-up call (${userRequestedTime || lead.preferredCallbackTime || "as requested"}). Topic: ${context.book_topic}`,
        existingContext: lead.context,
        fallbackTranscript: context.full_chat_transcript,
        agentNotes: (lead as any).agentNotes,
      });

      const { formatUnifiedLeadAwarenessBlock } = await import("@/lib/unifiedLeadContext");
      const unifiedAwareness = formatUnifiedLeadAwarenessBlock({
        lead,
        chats: aggregated.chatLog ? [aggregated.chatLog] : [],
        callLogs: recentCallLogs,
      });
      const fullScheduledCallContext = unifiedAwareness
        ? `${rawScheduledCallContext}\n${unifiedAwareness}`
        : rawScheduledCallContext;

      await Lead.updateOne(
        { _id: lead._id },
        {
          $set: {
            callStatus: "initiating",
            followUpStatus: "dialing",
            status: "contacted",
            context: fullScheduledCallContext,
            lastCalledAt: executedAt,
          },
          $unset: { activeScheduleToken: "" },
        }
      );

      const dynamicVariables: Record<string, string> = {
        advisor_name: scheduledAdvisorName,
        author_name: context.author_name,
        author_phone: context.author_phone,
        author_email: context.author_email,
        book_topic: context.book_topic,
        writing_stage: context.writing_stage,
        chat_summary: context.chat_summary,
        recommended_package: context.recommended_package,
        lead_source: context.lead_source,
        last_user_message: context.last_user_message,
        full_chat_transcript: context.full_chat_transcript,
        chat_history: context.chat_history || context.full_chat_transcript,
        opening_greeting: openingGreeting,
        call_direction: "outbound",
        ...billingVars,
        // The workflow start edges key off billing_entry: "billing" resumes Sarah, "forms" sends the onboarding forms.
        billing_entry: !isBillingCallback ? "none" : billingVars.billing_state === "pending" ? "billing" : "forms",
        service_track: lead.billing?.track || (context as any).service_track || "publishing",
        found: "true",
        company: "Marketing And Publishing House LLC",
        last_completed_stage: lead.lastCompletedStage || "intro",
        last_outcome: isCallbackFromBusy ? "busy_hangup" : lead.lastCallOutcome || "no_interaction",
        last_summary: context.chat_summary,
        context: fullScheduledCallContext,
        unified_context: unifiedAwareness || "No prior cross-channel activity recorded.",
        last_email_subject: (lead as any).lastEmailSubject || "None sent yet",
        human_agent_notes: scheduledAgentNotesBlock || "None",
        agent_instructions: scheduledAgentNotesBlock || "None",
        recent_calls_context: recentContext,
        ...getChannelPricingVars(isLive),
        channel: isLive ? "live" : "smm",
        chat_pricing_continuity_note:
          context.chat_pricing_continuity_note ||
          (isLive
            ? "No special discount was quoted prior to this call. Present standard Live Chat rates first."
            : "Standard SMM rates apply."),
        discount_given_in_chat: context.discount_given_in_chat || "false",
        quoted_plan_price: context.quoted_plan_price || "",
        quoted_plan_name: context.quoted_plan_name || "",
      };

      const response = await triggerOutboundCall(
        lead.phoneNumber,
        dynamicVariables,
        creds.targetAgentId,
        creds.targetPhoneId,
        { agent: { first_message: dynamicVariables.opening_greeting } }
      );

      if (response.success && response.conversation_id) {
        if (isBillingCallback) await clearBillingResume(lead._id);
        await recordInngestDialSuccess({
          lead,
          callLogId: newLog._id.toString(),
          conversationId: response.conversation_id,
          authorLabel: context.author_name || "Author",
          isScheduled: true,
          scheduleToken,
          runId,
          triggerSource: triggerSource || "inngest_scheduled_followup",
          executedAt,
        });
        return { success: true, conversation_id: response.conversation_id };
      }

      const errorMsg = response.error || "Failed to trigger scheduled outbound call";
      await recordInngestDialFailure({
        lead,
        callLogId: newLog._id.toString(),
        authorLabel: context.author_name || "Author",
        errorMsg,
        response,
        isLive,
        isScheduled: true,
        scheduleToken,
        runId,
        executedAt,
      });
      return { success: false, error: errorMsg };
    });
  }
);
