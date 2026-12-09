import { inngest } from "../client";
import connectDB from "@/lib/mongodb";
import Lead from "@/models/Lead";
import CallLog from "@/models/CallLog";
import ChatLogModel from "@/models/ChatLog";
import { triggerOutboundCall } from "@/lib/elevenlabs";
import {
  buildLeadConversationContext,
  formatAgentNotesBlock,
  formatChatMessagesTranscript,
  parseExistingLeadContext,
} from "@/lib/leadContextBuilder";
import {
  buildScenarioCallCopy,
  detectCallScenario,
  extractCleanFirstName,
  hasRealChatMessages,
  isWebsiteLiveLead,
} from "@/lib/callGreetingBuilder";
import { getAuthorName } from "@/lib/shared";
import { isHandedOff } from "@/services/handoff/salesHandoff.service";
import { getBillingDynamicVars } from "@/services/billing/billingState.service";
import {
  getChannelPricingVars,
  recordInngestDialFailure,
  recordInngestDialSuccess,
  resolveCallAdvisorName,
  resolveCallCredentials,
} from "./callWorkerHelpers";

const ACTIVE_STATUSES = ["initiating", "in_progress", "ringing"];

export const initiateOutboundCall = inngest.createFunction(
  { id: "initiate-outbound-call", triggers: [{ event: "calls/initiate" }] },
  async ({ event, step }) => {
    const { leadId, agentId, agentPhoneNumberId, triggerSource } = event.data as {
      leadId: string;
      agentId?: string;
      agentPhoneNumberId?: string;
      triggerSource?: string;
    };

    await connectDB();
    let lead = await Lead.findById(leadId);
    if (!lead) throw new Error(`Lead ${leadId} not found`);

    if (lead.callType === "auto" && String(lead.leadStanding || "open").toLowerCase() === "dead") {
      return { message: "Lead is marked Dead. Automated outbound call skipped." };
    }
    if (lead.callType === "auto" && !triggerSource?.includes("manual") && isHandedOff(lead)) {
      return { message: "Lead is with the sales team (Sales Queue). Automated outbound call skipped." };
    }
    if (ACTIVE_STATUSES.includes(lead.callStatus)) {
      return { message: "Call already initiated or is active." };
    }

    if (lead.callType === "auto" && lead.callDelayMinutes && lead.callDelayMinutes > 0) {
      await step.sleep("wait-for-delay", `${lead.callDelayMinutes}m`);
      await connectDB();
      lead = await Lead.findById(leadId);
      if (!lead || ACTIVE_STATUSES.includes(lead.callStatus)) {
        return { message: "Call status changed during delay. Aborting." };
      }
      if (String(lead.leadStanding || "open").toLowerCase() === "dead") {
        return { message: "Lead was marked Dead during delay. Automated call aborted." };
      }
    }

    return step.run("trigger-elevenlabs-call", async () => {
      await connectDB();
      const newLog = await CallLog.create({
        leadId: lead._id,
        callStatus: "initiating",
        ...(triggerSource ? { triggerSource } : {}),
      });
      await Lead.updateOne({ _id: lead._id }, { callStatus: "initiating", lastCalledAt: new Date() });

      const [callLogs, linkedChat] = await Promise.all([
        CallLog.find({ leadId: lead._id }).sort({ createdAt: -1 }).limit(5),
        ChatLogModel.findOne({ leadId: lead._id }).sort({ updatedAt: -1 }).lean(),
      ]);

      const recentCallsContext =
        callLogs.length > 0
          ? callLogs
              .map(
                (log, i) =>
                  `Call ${i + 1} (${new Date(log.createdAt).toLocaleDateString()}): ${
                    log.callSummary || `No summary available. Status: ${log.callStatus}`
                  }`
              )
              .join(" | ")
          : "No past calls found.";

      const authorFullName = getAuthorName(lead, "Author");
      const { existingTranscript } = parseExistingLeadContext(lead.context);
      const fullTranscript =
        formatChatMessagesTranscript(linkedChat?.messages || [], authorFullName) ||
        existingTranscript ||
        "";

      const humanAgentNotesBlock = formatAgentNotesBlock((lead as any).agentNotes);
      const fullContextForCall = buildLeadConversationContext({
        messages: linkedChat?.messages || [],
        authorName: authorFullName,
        existingContext: lead.context,
        fallbackTranscript: fullTranscript,
        agentNotes: (lead as any).agentNotes,
      });

      const isLive =
        agentId === "agent_3501m6gr91wxfvsa15dasd21334d" ||
        isWebsiteLiveLead({ lead, chatLog: linkedChat });
      const advisorName = await resolveCallAdvisorName(isLive);
      const friendlyName = extractCleanFirstName(lead.firstName) || "there";

      const scenario = detectCallScenario({ lead, chatLog: linkedChat, isLiveChannel: isLive });
      const scenarioCopy = buildScenarioCallCopy({
        scenario,
        lead,
        firstName: lead.firstName,
        advisorName,
        bookTopic: lead.bookTopic,
        writingStage: lead.writingStage,
        hasPriorChat: hasRealChatMessages(linkedChat),
      });

      const { aggregateChatContext } = await import("@/lib/chatToCall");
      const [aggregated, creds] = await Promise.all([
        aggregateChatContext(linkedChat?.senderPsid, {
          leadId: lead._id.toString(),
          channel: isLive ? "live" : "smm",
          author_name: authorFullName,
          author_phone: lead.phoneNumber,
          author_email: lead.email,
          book_topic: lead.bookTopic,
          writing_stage: lead.writingStage,
          advisorName,
        }).catch(() => null),
        resolveCallCredentials(isLive, agentId, agentPhoneNumberId),
      ]);

      const dynamicVariables: Record<string, string> = {
        found: "true",
        advisor_name: advisorName,
        author_name: friendlyName,
        author_phone: lead.phoneNumber,
        author_email: lead.email || "Not provided",
        company: lead.company || "Marketing And Publishing House LLC",
        book_topic: lead.bookTopic || aggregated?.context?.book_topic || "your book project",
        writing_stage: lead.writingStage || aggregated?.context?.writing_stage || "Not yet shared",
        recommended_package: aggregated?.context?.recommended_package || "",
        last_user_message: aggregated?.context?.last_user_message || "",
        chat_summary:
          linkedChat?.chatSummary || aggregated?.context?.chat_summary || scenarioCopy.chatSummaryFallback,
        opening_greeting: scenarioCopy.openingGreeting,
        lead_origin_type: scenarioCopy.leadOriginType,
        has_prior_chat: scenarioCopy.hasPriorChat,
        signup_form_message: scenarioCopy.signupFormMessage,
        signup_form_name: scenarioCopy.signupFormName,
        chat_pricing_continuity_note:
          aggregated?.context?.chat_pricing_continuity_note ||
          (isLive
            ? "No special discount was quoted prior to this call. Present standard Live Chat rates first."
            : "Standard SMM rates apply."),
        discount_given_in_chat: aggregated?.context?.discount_given_in_chat || "false",
        quoted_plan_price: aggregated?.context?.quoted_plan_price || "",
        quoted_plan_name: aggregated?.context?.quoted_plan_name || "",
        last_completed_stage: lead.lastCompletedStage || "no_interaction",
        last_outcome: lead.lastCallOutcome || "no_interaction",
        last_summary:
          lead.lastCallSummary || lead.callSummary || linkedChat?.chatSummary || "No previous summary available.",
        context: fullContextForCall,
        human_agent_notes: humanAgentNotesBlock || "None",
        agent_instructions: humanAgentNotesBlock || "None",
        full_chat_transcript: fullTranscript || "No prior chat log recorded.",
        chat_history: fullTranscript || "No prior chat log recorded.",
        recent_calls_context: recentCallsContext,
        call_direction: "outbound",
        ...(await getBillingDynamicVars(lead, true)),
        billing_entry: "none",
        business_context: JSON.stringify(lead),
        ...getChannelPricingVars(isLive),
        channel: isLive ? "live" : "smm",
      };

      const response = await triggerOutboundCall(
        lead.phoneNumber,
        dynamicVariables,
        creds.targetAgentId,
        creds.targetPhoneId,
        { agent: { first_message: scenarioCopy.openingGreeting } }
      );

      if (response.success && response.conversation_id) {
        await recordInngestDialSuccess({
          lead,
          callLogId: newLog._id.toString(),
          conversationId: response.conversation_id,
          authorLabel: authorFullName,
          triggerSource,
        });
        return { success: true, conversation_id: response.conversation_id };
      }

      const errorMsg = response.error || "Unknown error occurred";
      await recordInngestDialFailure({
        lead,
        callLogId: newLog._id.toString(),
        authorLabel: authorFullName,
        errorMsg,
        response,
        isLive,
      });
      return { success: false, error: errorMsg };
    });
  }
);
