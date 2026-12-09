/**
 * Global Email Configuration
 *
 * Reads default CC & IMAP configuration strictly from environment variables (.env)
 * unless overridden by database AppSetting configuration.
 */
export const CONSTANT_CC_EMAIL = process.env.CC_EMAIL?.trim() || '';

/**
 * Resolves the CC recipient for outgoing emails.
 * Uses customCc if provided, otherwise checks CC_EMAIL env var.
 */
export function getCcEmail(customCc?: string): string {
  if (customCc && customCc.trim()) {
    return customCc.trim();
  }
  return process.env.CC_EMAIL?.trim() || CONSTANT_CC_EMAIL;
}

export interface ImapConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export function getImapConfig(): ImapConfig {
  const host = process.env.IMAP_HOST?.trim() || 'mail.privateemail.com';
  const port = parseInt(process.env.IMAP_PORT?.trim() || '993', 10);
  const user =
    process.env.IMAP_USER?.trim() ||
    process.env.SMTP_USER?.trim() ||
    process.env.Email?.trim() ||
    '';
  const pass =
    process.env.IMAP_PASS?.trim() ||
    process.env.APP_PASSWORD?.trim() ||
    process.env.SMTP_PASS?.trim() ||
    '';

  return {
    host,
    port,
    secure: port === 993,
    user,
    pass,
  };
}

