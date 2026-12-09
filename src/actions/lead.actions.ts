"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { LeadStanding } from "@/models/Lead";
import * as leadQueryService from "@/services/lead/leadQuery.service";
import { canViewBrand, getActiveBrand } from "@/lib/activeBrand";
import * as leadCrudService from "@/services/lead/leadCrud.service";
import * as leadCallService from "@/services/lead/leadCall.service";
import * as leadNotesService from "@/services/lead/leadNotes.service";

export type { LeadFilterParams } from "@/services/lead/leadQuery.service";

function safeRevalidate(paths: string[]) {
  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch {
      // Ignore revalidation errors outside an active request store
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Lead Creation & Bulk Import                                                */
/* -------------------------------------------------------------------------- */

export async function createLead(formData: FormData) {
  await leadCrudService.createNewLead(formData);
  revalidatePath("/leads");
  redirect("/leads");
}

export async function importLeadsAction(payload: leadCrudService.ImportLeadsPayload) {
  const result = await leadCrudService.importLeads(payload);
  if (result.success) {
    safeRevalidate(["/leads", "/batches"]);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Outbound Voice Call Preview & Dispatch                                     */
/* -------------------------------------------------------------------------- */

export async function getLeadCallPreviewAction(leadId: string) {
  return leadCallService.buildLeadCallPreview(leadId);
}

export async function triggerManualCallWithVariablesAction(
  payload: leadCallService.ManualCallPayload
) {
  const result = await leadCallService.dispatchManualCallWithVariables(payload);
  if (result.success) {
    safeRevalidate(["/leads", `/leads/${payload.leadId}`, "/follow-ups", "/new-live-chat"]);
  }
  return result;
}

export async function triggerManualCall(leadId: string) {
  return triggerManualCallWithVariablesAction({ leadId });
}

/* -------------------------------------------------------------------------- */
/* Lead Queries, Filtering & Linked Chats                                     */
/* -------------------------------------------------------------------------- */

export async function getDashboardStats() {
  return leadQueryService.fetchDashboardStats();
}

export async function getLeads() {
  return leadQueryService.fetchAllLeads();
}

export async function getFilteredLeads(params: leadQueryService.LeadFilterParams = {}) {
  return leadQueryService.fetchFilteredLeads({ ...params, brand: await getActiveBrand() });
}

/** A lead from a brand the user cannot open is treated as not found. */
export async function getLeadById(id: string) {
  const lead = await leadQueryService.fetchLeadById(id);
  return lead && (await canViewBrand(lead.brand)) ? lead : null;
}

export async function getChatLogsForLeadAction(leadId: string) {
  return leadQueryService.fetchChatLogsForLead(leadId);
}

/* -------------------------------------------------------------------------- */
/* Lead Updates, Standing & Deletion                                          */
/* -------------------------------------------------------------------------- */

export async function updateLeadFollowUpAction(
  leadId: string,
  data: {
    preferredCallbackTime?: string;
    followUpNotes?: string;
    followUpStatus?: string;
    context?: string;
  }
) {
  const result = await leadCrudService.updateLeadFollowUp(leadId, data);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`, "/leads"]);
  }
  return result;
}

export async function updateLeadEmailAction(leadId: string, email: string) {
  const result = await leadCrudService.updateLeadEmail(leadId, email);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`, "/leads", "/emails", "/new-live-chat"]);
  }
  return result;
}

export async function deleteLeadAndHistory(leadId: string) {
  const result = await leadCrudService.deleteLeadWithHistory(leadId);
  if (result.success) {
    safeRevalidate(["/leads"]);
  }
  return result;
}

export async function deleteLeadsBulk(leadIds: string[]) {
  const result = await leadCrudService.bulkDeleteLeads(leadIds);
  if (result.success) {
    safeRevalidate(["/leads"]);
  }
  return result;
}

export async function updateLeadStandingAction(leadId: string, standing: LeadStanding) {
  const result = await leadCrudService.updateLeadStanding(leadId, standing);
  if (result.success) {
    safeRevalidate(["/leads", `/leads/${leadId}`]);
  }
  return result;
}

export async function approveLeadStayOpenAction(leadId: string) {
  const result = await leadCrudService.approveLeadStayOpen(leadId);
  if (result.success) {
    safeRevalidate(["/leads", `/leads/${leadId}`]);
  }
  return result;
}

export async function bulkUpdateLeadStandingAction(leadIds: string[], standing: LeadStanding) {
  const result = await leadCrudService.bulkUpdateLeadStanding(leadIds, standing);
  if (result.success) {
    safeRevalidate(["/leads"]);
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* Human Notes & AI Agent Instruction Notes                                   */
/* -------------------------------------------------------------------------- */

export async function addLeadHumanNote(
  leadId: string,
  content: string,
  authorName: string = "Consultant"
) {
  const result = await leadNotesService.addHumanNote(leadId, content, authorName);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`]);
  }
  return result;
}

export async function deleteLeadHumanNote(leadId: string, noteId: string) {
  const result = await leadNotesService.deleteHumanNote(leadId, noteId);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`]);
  }
  return result;
}

export async function addLeadAgentNote(
  leadId: string,
  content: string,
  authorName: string = "Consultant"
) {
  const result = await leadNotesService.addAgentNote(leadId, content, authorName);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`]);
  }
  return result;
}

export async function deleteLeadAgentNote(leadId: string, noteId: string) {
  const result = await leadNotesService.deleteAgentNote(leadId, noteId);
  if (result.success) {
    safeRevalidate([`/leads/${leadId}`]);
  }
  return result;
}
