import ChatLogModel from '@/models/ChatLog';
import { normalizePhoneDigits } from '@/lib/shared';

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds MongoDB $or filter clauses to match a ChatLog by the last 7 phone digits
 * and/or case-insensitive visitor email.
 */
export function buildLeadChatMatchOrClauses(params: {
  phoneNumber?: string | null;
  email?: string | null;
}): Record<string, any>[] {
  const cleanDigits = normalizePhoneDigits(params.phoneNumber || '').slice(-7);
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  const orClauses: Record<string, any>[] = [];

  if (cleanDigits) {
    orClauses.push(
      { 'messages.content': { $regex: cleanDigits } },
      { 'rawWebhookPayload.visitor.phone': { $regex: cleanDigits } }
    );
  }
  if (cleanEmail && cleanEmail.includes('@')) {
    orClauses.push({
      'rawWebhookPayload.visitor.email': new RegExp(`^${escapeRegExp(cleanEmail)}$`, 'i'),
    });
  }

  return orClauses;
}

/**
 * Finds the most recent ChatLog associated with a lead by leadId first, then falling back
 * to phone (last 7 digits) or visitor email.
 */
export async function findLatestChatLogForLead(params: {
  leadId?: any;
  phoneNumber?: string | null;
  email?: string | null;
  select?: string;
  populateLead?: boolean;
}): Promise<any | null> {
  const applyModifiers = (query: any) => {
    if (params.select) query = query.select(params.select);
    if (params.populateLead) query = query.populate('leadId');
    return query.sort({ updatedAt: -1 }).lean();
  };

  if (params.leadId) {
    const byId = await applyModifiers(ChatLogModel.findOne({ leadId: params.leadId }));
    if (byId) return byId;
  }

  const orClauses = buildLeadChatMatchOrClauses({
    phoneNumber: params.phoneNumber,
    email: params.email,
  });
  if (orClauses.length === 0) return null;

  return applyModifiers(ChatLogModel.findOne({ $or: orClauses }));
}

/**
 * Non-blockingly links the most recent unlinked ChatLog matching a new lead's phone or email.
 */
export async function autoLinkExistingChatToLead(params: {
  leadId: any;
  phoneNumber?: string | null;
  email?: string | null;
}): Promise<void> {
  try {
    const orClauses = buildLeadChatMatchOrClauses(params);
    if (orClauses.length === 0) return;

    const existingChat = await ChatLogModel.findOne({ $or: orClauses })
      .sort({ updatedAt: -1 })
      .select('_id leadId');

    if (existingChat && !existingChat.leadId) {
      existingChat.leadId = params.leadId;
      await existingChat.save();
    }
  } catch {
    // Non-fatal linking error
  }
}
