/**
 * Who an email is from and how to reach them. Resolved once per send from the ACTIVE live-chat settings
 * (see src/services/mail/emailIdentity.service.ts) and passed into the template, so the header phone,
 * call button, signature, sender name and reply-to always agree. Templates never read the database.
 */
export interface EmailIdentity {
  /** e.g. "Alex"; follows the live-chat advisor name in the DB. */
  advisorName: string;
  advisorTitle: string;
  /** Display form, e.g. "(972) 430-9144"; empty when no number is configured (phone UI is then hidden). */
  phoneDisplay: string;
  /** tel: link target, e.g. "tel:+19724309144"; empty with phoneDisplay. */
  phoneHref: string;
  /** Inbox display name, e.g. "Alex at Marketing & Publishing House". */
  senderName: string;
  /** Where author replies go (the advisor mailbox). */
  replyTo: string;
  /** Internal copy recipient; empty for none. */
  cc: string;
}

export interface EmailShellInput {
  identity: EmailIdentity;
  /** The <title>, also used by some clients as a fallback subject line. */
  title: string;
  /** Hidden inbox preview text shown next to the subject. */
  previewLine: string;
  /** Inner HTML built from the blocks. */
  body: string;
  /** Optional footer reference, e.g. "Invoice MP-1046" or "Proposal Ref: #MPH-123". */
  footerRef?: string;
}
