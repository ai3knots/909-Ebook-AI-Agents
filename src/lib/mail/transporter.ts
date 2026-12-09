import nodemailer, { type Transporter } from 'nodemailer';

export interface SmtpConfig {
  host: string | undefined;
  port: number;
  user: string | undefined;
  pass: string | undefined;
}

export interface SmtpConfigOptions {
  fallbackHost?: string;
  fallbackUser?: string;
}

/**
 * Resolves SMTP configuration from environment variables with optional caller-specific fallbacks.
 */
export function getSmtpConfig(options: SmtpConfigOptions = {}): SmtpConfig {
  const host = process.env.SMTP_HOST || options.fallbackHost;
  const parsedPort = Number(process.env.SMTP_PORT);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const user = process.env.SMTP_USER || options.fallbackUser;
  const pass = process.env.APP_PASSWORD || process.env.SMTP_PASS;

  return { host, port, user, pass };
}

/**
 * Returns true when host, user, and pass are all present in the resolved SMTP config.
 */
export function isSmtpConfigured(config: SmtpConfig): boolean {
  return Boolean(config.host && config.user && config.pass);
}

/**
 * Single centralized factory for Nodemailer SMTP transporters across all mail routes and helpers.
 */
export function createSmtpTransporter(config: SmtpConfig = getSmtpConfig()): Transporter {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

