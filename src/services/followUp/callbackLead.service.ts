import Lead from '@/models/Lead';
import CallLog from '@/models/CallLog';
import { buildPhoneSuffixRegex, getPhoneLast10 } from '@/lib/shared';

export interface CallbackLeadHints {
  /** ElevenLabs `system__conversation_id`: the exact call that asked for the callback. */
  conversationId?: string;
  /** Phone the agent passed (usually its {{author_phone}} variable). */
  authorPhone?: string;
  /** ElevenLabs `system__caller_id`: the author on inbound calls, our own number on outbound ones. */
  callerId?: string;
}

export type CallbackLeadMatch = 'conversation' | 'author_phone' | 'caller_id';

/** The lead whose own outbound call is this conversation (saved on the lead and call log at dial time). */
async function findLeadByConversation(conversationId?: string) {
  const id = String(conversationId || '').trim();
  if (!id) return null;
  const [lead, callLog] = await Promise.all([
    Lead.findOne({ elevenlabsConversationId: id }),
    CallLog.findOne({ elevenlabsConversationId: id }).select('leadId').lean(),
  ]);
  if (lead) return lead;
  return callLog?.leadId ? Lead.findById(callLog.leadId) : null;
}

/** Most recently updated lead for each phone, in one query; returns the first phone (in order) that matched. */
async function findLeadByPhones(phones: Array<{ last10: string; match: CallbackLeadMatch }>) {
  if (!phones.length) return null;
  const leads = await Lead.find({
    $or: phones.map((p) => ({ phoneNumber: { $regex: buildPhoneSuffixRegex(p.last10) } })),
  })
    .sort({ updatedAt: -1 })
    .limit(20);
  for (const phone of phones) {
    const lead = leads.find((l) => getPhoneLast10(l.phoneNumber) === phone.last10);
    if (lead) return { lead, match: phone.match };
  }
  return null;
}

/**
 * Finds the author a callback is for. Only evidence from THIS call is used (its conversation id, the phone
 * the agent passed, the inbound caller id). It never falls back to "whoever was active recently", which
 * used to reschedule a different author's callback.
 */
export async function resolveCallbackLead(hints: CallbackLeadHints) {
  const byConversation = await findLeadByConversation(hints.conversationId);
  if (byConversation) return { lead: byConversation, match: 'conversation' as CallbackLeadMatch };

  const phones: Array<{ last10: string; match: CallbackLeadMatch }> = [];
  const authorLast10 = getPhoneLast10(hints.authorPhone);
  const callerLast10 = getPhoneLast10(hints.callerId);
  if (authorLast10) phones.push({ last10: authorLast10, match: 'author_phone' });
  if (callerLast10 && callerLast10 !== authorLast10) phones.push({ last10: callerLast10, match: 'caller_id' });
  return findLeadByPhones(phones);
}
