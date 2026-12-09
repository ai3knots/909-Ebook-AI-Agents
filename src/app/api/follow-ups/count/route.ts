import { NextResponse } from "next/server";
import { getFollowUpDraftCounts } from "@/lib/followUp/drafts";

export const dynamic = "force-dynamic";

/**
 * GET /api/follow-ups/count: drafts awaiting approval, for the sidebar badge.
 * Not listed in the middleware's public prefixes, so it requires an admin session.
 */
export async function GET() {
  try {
    return NextResponse.json(await getFollowUpDraftCounts());
  } catch (error: unknown) {
    console.error("Error counting follow-up drafts:", error);
    return NextResponse.json({ error: "Failed to count drafts" }, { status: 500 });
  }
}
