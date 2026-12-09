import { createSmtpTransporter, getSmtpConfig } from '@/lib/mail/transporter';
import path from 'path';
import fs from 'fs';
import { getCcEmail } from '@/lib/emailConfig';
import { escapeHtml } from '@/lib/shared';
import {
  CONSTANT_ADVISOR_NAME,
  CONSTANT_ADVISOR_TITLE,
  CONSTANT_ADVISOR_PHONE,
  CONSTANT_ADVISOR_EMAIL,
  getAdvisorEmail,
  stripTrailingEmailSignature,
  isLegacyAdvisorPhone,
} from '@/services/chat/chatFollowUpEmail.service';

export interface SendFollowUpEmailAttachment {
  filename: string;
  path?: string;
  content?: Buffer | string;
  contentType?: string;
  url?: string;
}

export interface SendFollowUpEmailOptions {
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  advisorName?: string;
  advisorTitle?: string;
  companyName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  cc?: string;
  attachments?: SendFollowUpEmailAttachment[];
}

const MPH_SIGNATURE_LOGO_CID = 'mph-signature-logo';
const MPH_WEBSITE_URL = 'https://marketingandpublishinghousellc.com';
const MPH_WEBSITE_LABEL = 'marketingandpublishinghousellc.com';

/**
 * Builds a genuine, left-aligned 1-to-1 plain email layout with a clean executive
 * MPH logo signature footer — no newsletter banner, card wrapper, or dark footer.
 */
export function buildFollowUpHtml({
  recipientName,
  body,
  advisorName = CONSTANT_ADVISOR_NAME,
  advisorTitle = CONSTANT_ADVISOR_TITLE,
  companyName = 'Marketing & Publishing House LLC',
  advisorPhone = CONSTANT_ADVISOR_PHONE,
  advisorEmail = CONSTANT_ADVISOR_EMAIL,
  hasInlineLogo = true,
}: {
  recipientName?: string;
  body: string;
  advisorName?: string;
  advisorTitle?: string;
  companyName?: string;
  advisorPhone?: string;
  advisorEmail?: string;
  hasInlineLogo?: boolean;
}) {
  void recipientName;
  const resolvedPhone = !isLegacyAdvisorPhone(advisorPhone)
    ? advisorPhone.trim()
    : CONSTANT_ADVISOR_PHONE;
  const resolvedEmail = advisorEmail?.trim() || getAdvisorEmail();
  const cleanPhoneDigits = resolvedPhone.replace(/\D/g, '');
  const cleanBody = stripTrailingEmailSignature(body, resolvedEmail, resolvedPhone);

  // Convert plain text paragraphs safely into clean, natural Gmail-style paragraphs
  const paragraphs = cleanBody
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const safe = escapeHtml(p).replace(/\n/g, '<br/>');
      return `<p style="margin: 0 0 14px 0; color: #1f2937; font-size: 14px; line-height: 1.65;">${safe}</p>`;
    })
    .join('');

  const safeAdvisorName = escapeHtml(advisorName);
  const safeAdvisorTitle = escapeHtml(advisorTitle);
  const safeCompanyName = escapeHtml(companyName);
  const safePhone = escapeHtml(resolvedPhone);
  const safeEmail = escapeHtml(resolvedEmail);

  const logoCell = hasInlineLogo
    ? `<td valign="middle" style="padding: 2px 16px 2px 0;">
        <a href="${MPH_WEBSITE_URL}" target="_blank" style="text-decoration: none;">
          <img src="cid:${MPH_SIGNATURE_LOGO_CID}" alt="Marketing &amp; Publishing House LLC" width="108" height="54" style="display: block; width: 108px; height: auto; border: 0;" />
        </a>
      </td>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; font-family: Arial, Helvetica, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1f2937; -webkit-font-smoothing: antialiased;">
  <div style="max-width: 640px; padding: 4px 0; text-align: left;">
    ${paragraphs}

    <p style="margin: 18px 0 14px 0; color: #1f2937; font-size: 14px; line-height: 1.6;">Best regards,</p>

    <!-- Genuine Executive Email Signature Footer -->
    <table border="0" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse: collapse; margin-top: 4px;">
      <tr>
        ${logoCell}
        <td valign="middle" style="border-left: 2px solid #f59e0b; padding-left: 14px;">
          <div style="font-size: 15px; font-weight: 700; color: #0f172a; line-height: 1.3;">${safeAdvisorName}</div>
          <div style="font-size: 12.5px; color: #475569; line-height: 1.4; margin-top: 1px;">${safeAdvisorTitle}</div>
          <div style="font-size: 12.5px; font-weight: 600; color: #64748b; line-height: 1.4; margin-bottom: 6px;">${safeCompanyName}</div>
          <div style="font-size: 12.5px; color: #334155; line-height: 1.55;">
            <span style="color: #64748b;">Email:</span>
            <a href="mailto:${safeEmail}" style="color: #0369a1; text-decoration: none; font-weight: 600;">${safeEmail}</a>
          </div>
          <div style="font-size: 12.5px; color: #334155; line-height: 1.55;">
            <span style="color: #64748b;">Phone:</span>
            <a href="tel:${cleanPhoneDigits}" style="color: #0369a1; text-decoration: none; font-weight: 600;">${safePhone}</a>
          </div>
          <div style="font-size: 12px; color: #64748b; line-height: 1.5; margin-top: 2px;">
            <a href="${MPH_WEBSITE_URL}" target="_blank" style="color: #d97706; text-decoration: none; font-weight: 600;">${MPH_WEBSITE_LABEL}</a>
          </div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}

/**
 * Sends the follow-up email through verified SMTP
 */
export async function sendFollowUpEmailDirect(options: SendFollowUpEmailOptions) {
  const {
    to,
    recipientName,
    subject,
    body,
    advisorName = CONSTANT_ADVISOR_NAME,
    advisorTitle = CONSTANT_ADVISOR_TITLE,
    companyName = 'Marketing & Publishing House LLC',
    advisorPhone = CONSTANT_ADVISOR_PHONE,
    advisorEmail,
    cc,
  } = options;

  if (!to || !to.includes('@')) {
    throw new Error('Valid recipient email address is required.');
  }

  const smtp = getSmtpConfig({
    fallbackHost: 'mail.privateemail.com',
    fallbackUser: process.env.Email || CONSTANT_ADVISOR_EMAIL,
  });
  const resolvedAdvisorEmail = advisorEmail?.trim() || getAdvisorEmail();
  const resolvedAdvisorPhone = !isLegacyAdvisorPhone(advisorPhone)
    ? advisorPhone.trim()
    : CONSTANT_ADVISOR_PHONE;

  if (!smtp.user || !smtp.pass) {
    throw new Error('SMTP credentials (SMTP_USER / APP_PASSWORD) are not configured in environment variables.');
  }

  const transporter = createSmtpTransporter(smtp);

  const fromSender = `"${advisorName} | Marketing & Publishing House" <${smtp.user}>`;
  const resolvedCc = getCcEmail(cc);
  const cleanBodyText = stripTrailingEmailSignature(
    body,
    resolvedAdvisorEmail,
    resolvedAdvisorPhone
  );
  const plainTextWithSignature = `${cleanBodyText}\n\nBest regards,\n${advisorName}\n${advisorTitle}\n${companyName}\nEmail: ${resolvedAdvisorEmail}\nPhone: ${resolvedAdvisorPhone}\nWebsite: ${MPH_WEBSITE_URL}`;

  const signatureLogoPath = path.join(process.cwd(), 'public', 'mph-signature-logo.png');
  const hasInlineLogo = fs.existsSync(signatureLogoPath);

  const htmlContent = buildFollowUpHtml({
    recipientName,
    body: cleanBodyText,
    advisorName,
    advisorTitle,
    companyName,
    advisorPhone: resolvedAdvisorPhone,
    advisorEmail: resolvedAdvisorEmail,
    hasInlineLogo,
  });

  const nodemailerAttachments: any[] = (options.attachments || [])
    .map((att) => {
      let resolvedPath = att.path;
      if (!resolvedPath && att.url) {
        const cleanRel = att.url.replace(/^\/api\/uploads\//, '');
        resolvedPath = path.join(process.cwd(), 'public', 'uploads', cleanRel);
      }
      return {
        filename: att.filename,
        path: resolvedPath,
        content: att.content,
        contentType: att.contentType,
      };
    })
    .filter((a) => a.path || a.content);

  if (hasInlineLogo) {
    nodemailerAttachments.push({
      filename: 'mph-signature-logo.png',
      path: signatureLogoPath,
      cid: MPH_SIGNATURE_LOGO_CID,
      contentDisposition: 'inline',
      contentType: 'image/png',
    });
  }

  const mailOptions: any = {
    from: fromSender,
    to: to.trim(),
    cc: resolvedCc,
    replyTo: resolvedAdvisorEmail || smtp.user,
    subject: subject.trim(),
    text: plainTextWithSignature,
    html: htmlContent,
    ...(nodemailerAttachments.length > 0 ? { attachments: nodemailerAttachments } : {}),
  };

  const info = await transporter.sendMail(mailOptions);
  return {
    success: true,
    messageId: info.messageId,
    from: smtp.user,
    advisorEmail: resolvedAdvisorEmail,
    to: to.trim(),
    cc: resolvedCc,
  };
}

