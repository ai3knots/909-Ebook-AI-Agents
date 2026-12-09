import { NextResponse } from 'next/server';
import { createSmtpTransporter, getSmtpConfig, isSmtpConfigured } from '@/lib/mail/transporter';
import { getCcEmail } from '@/lib/emailConfig';
import {
  buildBaseEmailLayout,
  renderGreeting,
  renderProcessSection,
  renderPlanSection,
  renderAssurancesSection,
  renderCallToAction,
} from '@/lib/emailTemplates';

export interface SinglePlanProposalConfig {
  planKey: 'global' | 'kickstarter' | 'nationwide';
  planTitle: string;
  defaultPrice: string;
  successMessage: string;
  features: string[];
}

const PUBLISHING_PROCESS_STEPS = [
  { num: '1', title: 'Select Plan & Order', desc: 'Select your preferred publishing plan & place your order.' },
  { num: '2', title: 'Submit Manuscript', desc: 'Submit your manuscript to our project team.' },
  { num: '3', title: 'Editing & Typesetting', desc: 'Professional editing, formatting, and typesetting.' },
  { num: '4', title: 'Cover Design', desc: 'Creating custom, eye-catching book cover design.' },
  { num: '5', title: 'Proofreading & Revision', desc: 'Final proofreading and revision for quality assurance.' },
  { num: '6', title: 'Global Publishing', desc: 'Official launch and distribution across worldwide platforms.' },
];

function buildSinglePlanProposalHtml(
  config: SinglePlanProposalConfig,
  clientName: string,
  refId: string,
  price?: string
): string {
  const year = new Date().getFullYear();
  const name = clientName && clientName.trim() ? clientName.trim() : 'Author';
  const resolvedPrice = price || config.defaultPrice;

  const content = `
    ${renderGreeting(name)}
    ${renderProcessSection(PUBLISHING_PROCESS_STEPS)}
    ${renderPlanSection(config.planTitle, resolvedPrice, config.features, config.planKey)}
    ${renderAssurancesSection()}
    ${renderCallToAction()}
  `;

  return buildBaseEmailLayout(content, year, refId);
}

/**
 * Shared POST handler for /api/send-email/{global,kickstarter,nationwide}.
 */
export async function handleSinglePlanProposalPost(
  request: Request,
  config: SinglePlanProposalConfig
): Promise<NextResponse> {
  try {
    const body = await request.json();
    const { to, from, subject, message, name, price, cc } = body;

    if (!to) {
      return NextResponse.json(
        { success: false, message: 'Recipient email ("to") is required.' },
        { status: 400 }
      );
    }

    const smtp = getSmtpConfig();
    if (!isSmtpConfigured(smtp)) {
      console.error('SMTP Error: Missing SMTP environment variables.');
      return NextResponse.json(
        { success: false, message: 'SMTP server settings are missing in environment configuration.' },
        { status: 500 }
      );
    }

    const transporter = createSmtpTransporter(smtp);
    const clientName =
      name || (typeof message === 'string' && message.match(/Dear\s+([^,]+)/i)?.[1]) || '';
    const refId = 'MPH-' + Date.now().toString(36).toUpperCase();
    const htmlTemplate = buildSinglePlanProposalHtml(config, clientName, refId, price);

    await transporter.sendMail({
      from: `"Marketing & Publishing House" <${smtp.user}>`,
      to,
      cc: getCcEmail(cc),
      replyTo: from || undefined,
      subject: subject || `Your Book Publishing Proposal - ${clientName || 'Author'} [${refId}]`,
      text: `Dear ${clientName || 'Author'},\n\nThank you for speaking with us. Please view your official publishing proposal (Ref: ${refId}) in HTML view.`,
      html: htmlTemplate,
      headers: {
        'X-Entity-Ref-ID': refId,
        'X-Auto-Response-Suppress': 'OOF, AutoReply',
      },
    });

    return NextResponse.json({
      success: true,
      message: config.successMessage,
    });
  } catch (error) {
    console.error('Error sending email:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to send email', error: String(error) },
      { status: 500 }
    );
  }
}
