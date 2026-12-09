import mongoose from 'mongoose';
import ChatLogModel from '@/models/ChatLog';
import LeadModel from '@/models/Lead';
import { getBrand } from '@/lib/brands';

/**
 * Server-side stop for AI outbound calls to brands that don't use them (e.g. Studio: a human calls
 * back). The brand comes from the lead when known, else from the chat session. Returns an error
 * message when the call must not be placed, otherwise null.
 */
export async function brandCallBlockReason(sessionId?: string, leadId?: string): Promise<string | null> {
  let brand: unknown;
  if (leadId && mongoose.Types.ObjectId.isValid(leadId)) {
    brand = (await LeadModel.findById(leadId).select('brand').lean<{ brand?: string }>())?.brand;
  }
  if (brand === undefined && sessionId) {
    brand = (await ChatLogModel.findOne({ senderPsid: sessionId }).select('brand').lean<{ brand?: string }>())?.brand;
  }
  const config = getBrand(brand);
  return config.capabilities.aiOutboundCall
    ? null
    : `${config.company.displayName} does not use AI calls; a team member calls this lead back.`;
}
