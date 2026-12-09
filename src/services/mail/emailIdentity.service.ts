import { buildEmailIdentity, type EmailIdentity } from '@/lib/mail/template';
import { resolveAdvisorContactConfig } from '@/services/chat/followUpEmail/advisorConfig';

/**
 * Who every branded email is from, taken from the ACTIVE live-chat settings in the DB
 * (new_live_chat_runtime_config / chat_to_call_config): advisor name, live-chat phone number,
 * advisor mailbox and CC. Change them in the dashboard and the next email follows; no deploy needed.
 */
export { buildEmailIdentity };

/**
 * Resolves the identity for one send. Always the live-chat channel: every email shows the active
 * live-chat number. Never throws (resolveAdvisorContactConfig falls back to .env defaults).
 */
export async function resolveEmailIdentity(): Promise<EmailIdentity> {
  return buildEmailIdentity(await resolveAdvisorContactConfig('live'));
}
