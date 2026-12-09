import { serve } from "inngest/next";
import { inngest } from "../../../inngest/client";
import { initiateOutboundCall, scheduleChatFollowupCall } from "../../../inngest/functions";
import { sweepChatFollowUps } from "../../../inngest/followUps";
import { sweepBillingPayments } from "../../../inngest/pendingPayments";
import { retryFailedEmails } from "../../../inngest/emailOutbox";
import { sweepSignupRecovery } from "../../../inngest/signupRecovery";

// Create an API that serves zero-dependency npx inngest-cli
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    initiateOutboundCall,
    scheduleChatFollowupCall,
    sweepChatFollowUps,
    sweepBillingPayments,
    retryFailedEmails,
    sweepSignupRecovery,
  ],
});
