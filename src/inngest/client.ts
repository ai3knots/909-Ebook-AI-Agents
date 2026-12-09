import { Inngest } from "inngest";

// Create a client to send and receive events
export const inngest = new Inngest({
  id: "909-ebook-ai-agents",
  baseUrl: process.env.INNGEST_BASE_URL || undefined,
  isDev: Boolean(process.env.INNGEST_BASE_URL || process.env.INNGEST_DEV),
  eventKey: process.env.INNGEST_EVENT_KEY || (process.env.INNGEST_BASE_URL ? "dev" : undefined),
});
