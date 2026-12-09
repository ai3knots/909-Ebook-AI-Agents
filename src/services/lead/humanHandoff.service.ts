import { createSystemNotification } from '@/lib/notifications';
import { getBrand, type BrandKey } from '@/lib/brands';
import { sendPushToBrand } from '@/services/push/webPush.service';

/**
 * Human call-back hand-off for lead-only brands: the live chat captured a lead and a person
 * from the team calls them. Nothing here dials or queues an AI call.
 *
 * Fires at most twice per lead: once when the first contact detail arrives and once when the
 * phone number arrives (dedupe keys), so an email-then-phone chat does not spam the team.
 */
export interface HumanHandoffLead {
  leadId: string;
  brand: BrandKey;
  fullName: string;
  phone?: string;
  email?: string;
  bookTopic?: string;
  preferredTime?: string;
  chatSessionId?: string;
}

function hasRealPhone(phone?: string): boolean {
  return Boolean(phone) && !/^(pending|not provided)/i.test(phone!.trim());
}

function buildHandoffMessage(lead: HumanHandoffLead, withPhone: boolean): string {
  const contact = [withPhone ? `Phone: ${lead.phone}` : '', lead.email ? `Email: ${lead.email}` : '']
    .filter(Boolean)
    .join(' · ');
  const topic = lead.bookTopic && !/^not specified$/i.test(lead.bookTopic) ? ` Book: ${lead.bookTopic}.` : '';
  const when = lead.preferredTime ? ` Preferred time: ${lead.preferredTime}.` : '';
  const next = withPhone ? 'Please call them back.' : 'No phone yet - follow up by email.';
  return `${lead.fullName} left their details in live chat (${contact}).${topic}${when} ${next}`;
}

export async function notifyHumanCallbackLead(lead: HumanHandoffLead): Promise<void> {
  const withPhone = hasRealPhone(lead.phone);
  const brand = getBrand(lead.brand);
  const title = `${brand.company.badge}: new live chat lead - ${withPhone ? 'call back' : 'email only so far'}`;
  const message = buildHandoffMessage(lead, withPhone);
  const { created } = await createSystemNotification({
    type: 'system',
    severity: withPhone ? 'success' : 'info',
    title,
    message,
    leadId: lead.leadId,
    chatId: lead.chatSessionId,
    linkUrl: `/leads/${lead.leadId}`,
    brand: brand.key,
    metadata: { handoff: 'human_callback', preferredTime: lead.preferredTime || null },
    dedupeKey: `human_handoff:${lead.leadId}:${withPhone ? 'phone' : 'contact'}`,
  });
  if (!created) return;
  await sendPushToBrand(brand.key, {
    title,
    body: message,
    url: `/leads/${lead.leadId}`,
    tag: `lead_${lead.leadId}`,
    renotify: true,
    icon: brand.company.logoUrl,
  });
}
