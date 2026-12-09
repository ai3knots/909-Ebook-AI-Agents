import { inngest } from "./client";
import { sweepPendingPayments } from "../services/billing/pendingPayments.service";

/**
 * Payments that arrive after the call (wire, ACH, check, pay-later): every 15 minutes, check the agent's open
 * invoices and email the onboarding forms for the ones that are now paid.
 */
export const sweepBillingPayments = inngest.createFunction(
  {
    id: "sweep-billing-payments",
    triggers: [{ cron: "*/15 * * * *" }],
    concurrency: 1,
    retries: 1,
  },
  async ({ step }) => step.run("check-open-invoices", async () => sweepPendingPayments())
);
