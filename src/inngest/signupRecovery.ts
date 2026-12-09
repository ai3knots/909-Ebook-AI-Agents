import { inngest } from "./client";
import { runSignupRecoverySweep } from "../services/lead/signupRecovery.service";

/**
 * Website sign-ups that never got a call: every 15 minutes, dial a small batch of the ones that are
 * inside their local 8 AM – 8 PM window (one recovery attempt per lead; normal retries follow).
 */
export const sweepSignupRecovery = inngest.createFunction(
  {
    id: "sweep-signup-recovery",
    triggers: [{ cron: "*/15 * * * *" }],
    concurrency: 1,
    retries: 1,
  },
  async ({ step }) => step.run("dial-never-called-signups", async () => runSignupRecoverySweep())
);
