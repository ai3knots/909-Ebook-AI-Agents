import { createSmtpTransporter, getSmtpConfig, isSmtpConfigured } from '@/lib/mail/transporter';
import { getErrorMessage } from '@/lib/shared';
import type { EmailIdentity } from '@/lib/mail/template';

/**
 * The one way branded emails leave the system: sender "<advisor> at Marketing & Publishing House" on the
 * SMTP mailbox, replies to the advisor, CC to the active CC. Never throws; callers decide what a failure means.
 */
export interface BrandedEmailInput {
  identity: EmailIdentity;
  to: string;
  subject: string;
  html: string;
  /** Plain-text alternative; improves deliverability and is what some clients show. */
  text?: string;
  /** Overrides identity.cc; pass '' to send without CC. */
  cc?: string;
  attachments?: Array<{ filename: string; content?: Buffer | string; path?: string; contentType?: string }>;
  headers?: Record<string, string>;
}

export interface BrandedEmailResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export async function sendBrandedEmail(input: BrandedEmailInput): Promise<BrandedEmailResult> {
  const smtp = getSmtpConfig();
  if (!isSmtpConfigured(smtp)) return { ok: false, error: 'SMTP is not configured.' };
  const cc = input.cc ?? input.identity.cc;
  try {
    const info = await createSmtpTransporter(smtp).sendMail({
      from: `"${input.identity.senderName.replace(/"/g, '')}" <${smtp.user}>`,
      to: input.to,
      ...(cc ? { cc } : {}),
      ...(input.identity.replyTo ? { replyTo: input.identity.replyTo } : {}),
      subject: input.subject,
      html: input.html,
      ...(input.text ? { text: input.text } : {}),
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
      ...(input.headers ? { headers: input.headers } : {}),
    });
    return { ok: true, messageId: info?.messageId };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) };
  }
}
