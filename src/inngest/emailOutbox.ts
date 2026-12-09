import { inngest } from "./client";
import { processEmailOutbox } from "../services/mail/emailOutbox.service";

/** Every 5 minutes: retries the voice agent's plan emails that have not gone out yet. */
export const retryFailedEmails = inngest.createFunction(
  {
    id: "retry-failed-emails",
    triggers: [{ cron: "*/5 * * * *" }],
    concurrency: 1,
    retries: 1,
  },
  async ({ step }) => step.run("retry-email-outbox", async () => processEmailOutbox())
);
