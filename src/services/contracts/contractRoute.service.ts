import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { createSmtpTransporter, getSmtpConfig, isSmtpConfigured } from '@/lib/mail/transporter';
import { getCcEmail } from '@/lib/emailConfig';
import { renderContractPdfBuffer } from '@/lib/contracts/renderContract';
import type { ContractProps } from '@/components/contracts/ContractDocument';
import { formatPrice } from '@/lib/utils/formatPrice';
import { escapeHtml, getErrorMessage } from '@/lib/shared';

export interface ContractRoutePlanConfig {
  slug: 'global' | 'kickstarter' | 'nationwide';
  defaultGetPlanName: string;
  defaultPostPlanName: string;
  defaultPrice: string;
  scopeOfServices: string[];
}

function getTimestampString(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function getEstLongDate(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());
}

/**
 * Shared GET handler for generating and streaming a React-PDF contract inline.
 */
export async function handleContractGet(
  request: NextRequest,
  config: ContractRoutePlanConfig
): Promise<NextResponse> {
  try {
    const searchParams = request.nextUrl.searchParams;
    const clientName = searchParams.get('clientName') || searchParams.get('name') || 'Ron Boucher';
    const planName = searchParams.get('planName') || config.defaultGetPlanName;
    const price = formatPrice(searchParams.get('price') ?? undefined, config.defaultPrice);
    const date = getEstLongDate();

    const contractData: ContractProps = {
      clientName,
      planName,
      price,
      date,
    };

    const pdfBuffer = await renderContractPdfBuffer(contractData);
    const timestamp = getTimestampString();
    const safeName = clientName.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `document_${safeName}_${timestamp}.pdf`;

    return new NextResponse(pdfBuffer as any, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
      },
    });
  } catch (error: unknown) {
    console.error('Error generating React-PDF contract:', error);
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Failed to generate contract PDF') },
      { status: 500 }
    );
  }
}

/**
 * Shared POST handler for generating a React-PDF contract, persisting uniquely-named files
 * asynchronously in development, and optionally emailing the PDF via centralized SMTP.
 */
export async function handleContractPost(
  request: NextRequest,
  config: ContractRoutePlanConfig
): Promise<NextResponse> {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      clientName,
      name,
      email,
      to,
      planName,
      price,
      sendEmail = false,
    } = body;

    const authorName = (clientName || name || 'Valued Author').trim();
    const recipientEmail = (email || to || '').trim();
    const finalPlanName = planName || config.defaultPostPlanName;
    const finalPrice = formatPrice(price, config.defaultPrice);
    const date = getEstLongDate();

    const contractData: ContractProps = {
      clientName: authorName,
      planName: finalPlanName,
      price: finalPrice,
      date,
      scopeOfServices: config.scopeOfServices,
    };

    // 1. Generate the PDF buffer using React-PDF JSX
    const pdfBuffer = await renderContractPdfBuffer(contractData);
    const timestamp = getTimestampString();
    const safeName = authorName.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `document_${safeName}_${timestamp}.pdf`;
    const refId = 'MPH-CTR-' + Date.now().toString(36).toUpperCase();

    // Save uniquely-named PDF asynchronously in local development (avoid blocking event loop or clobbering shared document.pdf)
    if (process.env.NODE_ENV !== 'production') {
      try {
        const outputDir = path.join(process.cwd(), 'generated_contracts');
        const publicDir = path.join(process.cwd(), 'public', 'contracts');
        await Promise.all([
          fs.promises.mkdir(outputDir, { recursive: true }),
          fs.promises.mkdir(publicDir, { recursive: true }),
        ]);
        await Promise.all([
          fs.promises.writeFile(path.join(outputDir, filename), pdfBuffer),
          fs.promises.writeFile(path.join(publicDir, filename), pdfBuffer),
        ]);
      } catch (fsErr) {
        console.error('Failed to save PDF physically:', fsErr);
      }
    }

    // 2. Optionally email the contract directly
    let emailSent = false;
    if (sendEmail && recipientEmail) {
      const smtp = getSmtpConfig();
      if (!isSmtpConfigured(smtp)) {
        return NextResponse.json(
          { success: false, error: 'SMTP server settings are missing in environment configuration.' },
          { status: 500 }
        );
      }

      const transporter = createSmtpTransporter(smtp);
      const safeAuthor = escapeHtml(authorName);
      const safePlan = escapeHtml(finalPlanName);
      const safePrice = escapeHtml(finalPrice);
      const safeRef = escapeHtml(refId);
      const safeDate = escapeHtml(date);

      const emailHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 10px; border: 1px solid #e2e8f0; overflow: hidden;">
          <div style="background: #ec8526; padding: 24px; text-align: center; color: #ffffff;">
            <h1 style="margin: 0; font-size: 20px; letter-spacing: 0.5px;">MARKETING & PUBLISHING HOUSE</h1>
            <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.95;">Official Publishing Service Contract & NDA</p>
          </div>
          <div style="padding: 24px; color: #1e293b; line-height: 1.6;">
            <p style="font-size: 15px;">Dear <strong>${safeAuthor}</strong>,</p>
            <p>Thank you for choosing Marketing & Publishing House LLC. Attached to this email is your official <strong>${safePlan} Service Contract & Non-Disclosure Agreement (NDA)</strong> [Ref: <code>${safeRef}</code>].</p>
            <div style="background: #f8fafc; border-left: 4px solid #ec8526; padding: 14px 18px; margin: 18px 0; border-radius: 4px;">
              <p style="margin: 0; font-weight: 600; font-size: 14px;">Contract Summary:</p>
              <ul style="margin: 8px 0 0 0; padding-left: 18px; font-size: 13px; color: #475569;">
                <li><strong>Author:</strong> ${safeAuthor}</li>
                <li><strong>Plan:</strong> ${safePlan}</li>
                <li><strong>Total Investment:</strong> ${safePrice}</li>
                <li><strong>Dated:</strong> ${safeDate}</li>
              </ul>
            </div>
            <p style="font-size: 13px; color: #64748b;">Please review the attached PDF document. If you have any questions, reply directly to this email or call our direct line at (229) 355-4499.</p>
            <p style="margin-top: 24px; font-size: 14px;">Warm regards,<br><strong>Emma</strong><br>Marketing & Publishing House LLC</p>
          </div>
        </div>
      `;

      await transporter.sendMail({
        from: `"Marketing & Publishing House" <${smtp.user}>`,
        to: recipientEmail,
        cc: getCcEmail(),
        subject: `Your Book Publishing Service Contract - ${authorName} [${refId}]`,
        html: emailHtml,
        attachments: [
          {
            filename,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      emailSent = true;
    }

    return NextResponse.json({
      success: true,
      refId,
      contract: {
        clientName: authorName,
        planName: finalPlanName,
        price: finalPrice,
        date,
        filename,
      },
      emailSent,
      downloadUrl: `/api/contracts/${config.slug}?clientName=${encodeURIComponent(authorName)}&price=${encodeURIComponent(finalPrice)}&planName=${encodeURIComponent(finalPlanName)}`,
      pdfBase64: pdfBuffer.toString('base64'),
    });
  } catch (error: unknown) {
    console.error('Error handling contract API request:', error);
    return NextResponse.json(
      { success: false, error: getErrorMessage(error, 'Internal server error') },
      { status: 500 }
    );
  }
}
