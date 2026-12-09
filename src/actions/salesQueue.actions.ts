"use server";

import { revalidatePath } from "next/cache";
import { isValidObjectId } from "mongoose";
import { getSessionUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/shared";
import { claimSalesLead, closeSalesLead } from "@/services/handoff/salesQueue.service";

function refresh() {
  try {
    revalidatePath("/sales-queue");
  } catch {
    // ignore revalidation errors outside a request store
  }
}

export async function claimSalesLeadAction(leadId: string): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return fail("Please sign in again.");
  if (!isValidObjectId(leadId)) return fail("Invalid lead.");
  const result = await claimSalesLead(leadId, user.email);
  refresh();
  return result;
}

export async function closeSalesLeadAction(leadId: string, closedAs: "dead" | "handled"): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return fail("Please sign in again.");
  if (!isValidObjectId(leadId) || !["dead", "handled"].includes(closedAs)) return fail("Invalid request.");
  const result = await closeSalesLead(leadId, closedAs);
  refresh();
  return result;
}
