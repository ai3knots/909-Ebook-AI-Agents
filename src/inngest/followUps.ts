import { inngest } from "./client";
import connectDB from "../lib/mongodb";
import { markOverdueScheduledFollowUpsForReview } from "../lib/followUpHistory";
import { runFollowUpSweep } from "../lib/followUp/sweep";

/**
 * Sweep for unanswered Messenger / Instagram conversations, every 10 minutes: the follow-up rules work in
 * hours (4h not opened, 23h opened but unanswered) inside Meta's 24h messaging window, so an hourly
 * run would be too coarse. Cheap when there is nothing to do.
 * Inert unless a channel is enabled in the follow-up settings (see lib/followUp/config.ts).
 * `concurrency: 1` keeps overlapping runs from working on the same chats.
 */
export const sweepChatFollowUps = inngest.createFunction(
  {
    id: "sweep-chat-followups",
    triggers: [{ cron: "*/10 * * * *" }],
    concurrency: 1,
    retries: 1,
  },
  async ({ step }) => {
    const chatSweep = await step.run("run-followup-sweep", async () => runFollowUpSweep());
    const overdueReview = await step.run("mark-overdue-scheduled-calls-for-review", async () => {
      await connectDB();
      return markOverdueScheduledFollowUpsForReview();
    });
    return { chatSweep, overdueReview };
  }
);
