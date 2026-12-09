import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { formatUsPhone, getPhoneLast10, hasValidPhoneDigits } from '@/lib/shared/phone';
import { EMAIL_COMPANY } from './brand';
import type { EmailIdentity } from './types';

export interface AdvisorContact {
  advisorName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  ccEmail?: string;
}

/**
 * Pure mapping from contact settings to the identity the templates use. Live sends get the contact from the
 * DB (services/mail/emailIdentity.service.ts); previews and direct HTML builders can pass values in.
 */
export function buildEmailIdentity(contact: AdvisorContact): EmailIdentity {
  const advisorName = contact.advisorName?.trim() || LIVE_CHAT_ADVISOR.name;
  const hasPhone = hasValidPhoneDigits(contact.advisorPhone);
  return {
    advisorName,
    advisorTitle: LIVE_CHAT_ADVISOR.roleTitle,
    phoneDisplay: hasPhone ? formatUsPhone(contact.advisorPhone) : '',
    phoneHref: hasPhone ? `tel:+1${getPhoneLast10(contact.advisorPhone)}` : '',
    senderName: `${advisorName} at ${EMAIL_COMPANY.displayName}`,
    replyTo: contact.advisorEmail?.trim() || '',
    cc: contact.ccEmail?.trim() || '',
  };
}
