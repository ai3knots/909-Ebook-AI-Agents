import { serializeDoc } from '@/lib/shared';

/**
 * Helper to serialize Mongoose ChatLog documents into 100% plain JS objects
 * for safe passing from Server Components to Client Components in Next.js.
 */
export function sanitizeChatLog(doc: any) {
  if (!doc) return null;

  const lead = doc.leadId;
  let serializedLead: any = null;
  if (lead) {
    if (typeof lead === 'object' && lead._id) {
      serializedLead = {
        _id: lead._id.toString(),
        firstName: lead.firstName || '',
        lastName: lead.lastName || '',
        email: lead.email || '',
        phoneNumber: lead.phoneNumber || '',
        bookTopic: lead.bookTopic || '',
        writingStage: lead.writingStage || '',
        callStatus: lead.callStatus || 'pending',
        profilePic: lead.profilePic || '',
        socialUsername: lead.socialUsername || '',
      };
    } else {
      serializedLead = { _id: lead.toString() };
    }
  }

  return {
    _id: doc._id ? doc._id.toString() : '',
    leadId: serializedLead,
    elevenlabsConversationId: doc.elevenlabsConversationId || null,
    senderPsid: doc.senderPsid || '',
    platform: doc.platform || 'web',
    profilePic:
      doc.profilePic ||
      doc.rawWebhookPayload?.visitor?.profilePic ||
      doc.rawWebhookPayload?.profilePic ||
      serializedLead?.profilePic ||
      null,
    messages: Array.isArray(doc.messages)
      ? doc.messages.map((m: any) => ({
          mid: m.mid || null,
          role: m.role || 'user',
          content:
            typeof m.content === 'string'
              ? m.content
              : JSON.stringify(m.content),
          options: Array.isArray(m.options) ? m.options : undefined,
          seen: Boolean(m.seen),
          seenAt: m.seenAt
            ? m.seenAt instanceof Date
              ? m.seenAt.toISOString()
              : String(m.seenAt)
            : null,
          attachments: Array.isArray(m.attachments)
            ? m.attachments.map((a: any) => ({
                type: a.type || 'image',
                url: a.url || '',
                name: a.name || '',
              }))
            : [],
          reactions: Array.isArray(m.reactions)
            ? m.reactions.map((r: any) => ({
                emoji: r.emoji,
                by: r.by || 'user',
                timestamp: r.timestamp
                  ? r.timestamp instanceof Date
                    ? r.timestamp.toISOString()
                    : String(r.timestamp)
                  : null,
              }))
            : [],
          timestamp: m.timestamp
            ? m.timestamp instanceof Date
              ? m.timestamp.toISOString()
              : String(m.timestamp)
            : null,
        }))
      : [],
    chatStatus: doc.chatStatus || 'completed',
    chatType: doc.chatType || 'SMM',
    agentEnabled: doc.agentEnabled !== false,
    chatSummary: doc.chatSummary || '',
    chatErrorReason: doc.chatErrorReason || '',
    chatOutcome: doc.chatOutcome || '',
    followUpRequired: Boolean(doc.followUpRequired),
    lastSeenAt: doc.lastSeenAt
      ? doc.lastSeenAt instanceof Date
        ? doc.lastSeenAt.toISOString()
        : String(doc.lastSeenAt)
      : null,
    visitorLastSeenAt: doc.visitorLastSeenAt
      ? doc.visitorLastSeenAt instanceof Date
        ? doc.visitorLastSeenAt.toISOString()
        : String(doc.visitorLastSeenAt)
      : null,
    adminLastSeenAt: doc.adminLastSeenAt
      ? doc.adminLastSeenAt instanceof Date
        ? doc.adminLastSeenAt.toISOString()
        : String(doc.adminLastSeenAt)
      : null,
    rawWebhookPayload: doc.rawWebhookPayload
      ? serializeDoc(doc.rawWebhookPayload)
      : null,
    ip: doc.ip || doc.rawWebhookPayload?.visitor?.ip || null,
    country: doc.country || doc.rawWebhookPayload?.visitor?.country || null,
    countryCode:
      doc.countryCode || doc.rawWebhookPayload?.visitor?.countryCode || null,
    city: doc.city || doc.rawWebhookPayload?.visitor?.city || null,
    region: doc.region || doc.rawWebhookPayload?.visitor?.region || null,
    regionCode:
      doc.regionCode || doc.rawWebhookPayload?.visitor?.regionCode || null,
    postalCode:
      doc.postalCode || doc.rawWebhookPayload?.visitor?.postalCode || null,
    fullAddress:
      doc.fullAddress || doc.rawWebhookPayload?.visitor?.fullAddress || null,
    pageUrl: doc.pageUrl || doc.rawWebhookPayload?.visitor?.pageUrl || null,
    pageTitle:
      doc.pageTitle || doc.rawWebhookPayload?.visitor?.pageTitle || null,
    referrer: doc.referrer || doc.rawWebhookPayload?.visitor?.referrer || null,
    visitCount:
      doc.visitCount ||
      doc.rawWebhookPayload?.visitor?.visitCount ||
      doc.rawWebhookPayload?.visitor?.pageViews ||
      1,
    stayDurationSeconds:
      doc.stayDurationSeconds ||
      doc.rawWebhookPayload?.visitor?.stayDurationSeconds ||
      0,
    createdAt: doc.createdAt
      ? doc.createdAt instanceof Date
        ? doc.createdAt.toISOString()
        : String(doc.createdAt)
      : new Date().toISOString(),
    updatedAt: doc.updatedAt
      ? doc.updatedAt instanceof Date
        ? doc.updatedAt.toISOString()
        : String(doc.updatedAt)
      : new Date().toISOString(),
  };
}

export function sanitizeChatLogs(docs: any[]) {
  if (!Array.isArray(docs)) return [];
  return docs.map(sanitizeChatLog);
}
