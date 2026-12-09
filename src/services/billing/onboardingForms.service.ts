import { isValidEmail } from '@/lib/shared';
import * as t from '@/lib/mail/template';
import type { EmailIdentity } from '@/lib/mail/template';
import { resolveEmailIdentity } from '@/services/mail/emailIdentity.service';
import { sendBrandedEmail } from '@/services/mail/sendBrandedEmail';
import {
  formsForTrack,
  normalizeTrack,
  type OnboardingForm,
} from '@/lib/onboardingFormsConfig';
import { getEffectiveInvoiceStatus } from './paymentStatus.service';
import { markFormsSent } from './billingState.service';
import { notifyProjectManager } from './projectManagerEmail.service';
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const recentSends = new Map<string, number>();

export interface SendFormsInput {
  name?: string;
  email?: string;
  share_token?: string;
  service_track?: string;
  is_childrens_book?: boolean | string;
}

export interface SendFormsResult {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  sent?: string[];
  skipped?: string[];
}

const FORMS_SUBJECT = 'Welcome aboard - your onboarding forms';
const FORMS_WELCOME =
  'It was a pleasure speaking with you today, and thank you for trusting us with your book. Welcome to the Marketing & Publishing House family!';
const FORMS_NEXT =
  'Once you have filled in the form, your dedicated project manager will reach out to you shortly to walk you through the next steps.';
const FORMS_QUESTIONS = 'If you have any questions in the meantime, just reply to this email and we will be glad to help.';

function formsIntro(count: number): string {
  return `To help your team get started on the right foot, please take a few minutes to complete ${count > 1 ? 'the forms' : 'the form'} below. The more detail you share, the better we can match your vision.`;
}

export function renderFormsHtml(name: string, forms: OnboardingForm[], identity: EmailIdentity): string {
  return t.renderEmailShell({
    identity,
    title: FORMS_SUBJECT,
    previewLine: 'Welcome to the Marketing & Publishing House family. A few quick forms to get your project started.',
    body: [
      t.greeting(name),
      t.paragraph(FORMS_WELCOME),
      t.paragraph(formsIntro(forms.length)),
      ...forms.filter((f) => f.url).map((f) => t.linkItem(f.title, f.description, f.url || '', 'Fill in form')),
      t.sectionBox('What happens next', t.paragraph(FORMS_NEXT)),
      t.paragraph(FORMS_QUESTIONS),
      t.signature(identity),
    ].join('\n'),
  });
}

function renderFormsText(name: string, forms: OnboardingForm[], identity: EmailIdentity): string {
  const first = (name || 'there').trim().split(/\s+/)[0] || 'there';
  return [
    `Hi ${first},`,
    FORMS_WELCOME,
    formsIntro(forms.length),
    ...forms.map((f, i) => `${i + 1}. ${f.title}: ${f.url}\n   ${f.description}`),
    `What happens next: ${FORMS_NEXT}`,
    FORMS_QUESTIONS,
    `Warm regards,\n${identity.advisorName}\n${t.EMAIL_COMPANY.legalName}`,
  ].join('\n\n');
}

function validateInput(input: SendFormsInput): string | null {
  if (!isValidEmail(input.email)) return 'A valid client email is required.';
  if (!input.share_token?.trim()) return 'share_token is required to confirm payment.';
  return null;
}

/** Payment must be confirmed AND the paid invoice must belong to the email the forms go to. */
async function checkPaid(shareToken: string, email: string): Promise<string | null> {
  const status = await getEffectiveInvoiceStatus(shareToken);
  if (!status.ok) return status.error || 'Could not verify payment.';
  if (!status.paid) return 'Payment is not confirmed yet. Forms were not sent.';
  if (!status.clientEmail || status.clientEmail.trim().toLowerCase() !== email.trim().toLowerCase()) {
    return 'This invoice does not belong to that email. Forms were not sent.';
  }
  return null;
}

/** Sends the relevant onboarding forms, but only after payment is verified live. */
export async function sendOnboardingForms(input: SendFormsInput): Promise<SendFormsResult> {
  const invalid = validateInput(input);
  if (invalid) return { ok: false, error: invalid };

  const track = normalizeTrack(input.service_track);
  const key = `${input.email!.trim().toLowerCase()}|${track}`;
  const last = recentSends.get(key);
  if (last && Date.now() - last < DEDUPE_WINDOW_MS) return { ok: true, duplicate: true };

  const unpaid = await checkPaid(input.share_token!, input.email!);
  if (unpaid) return { ok: false, error: unpaid };

  const result = await deliverFormsEmail(input);
  if (result.ok && result.sent?.length) {
    recentSends.set(key, Date.now());
    await markFormsSent(input.email);
  }
  // Payment is verified at this point, so the project manager is told even if the forms email failed.
  await notifyProjectManager({ name: input.name, email: input.email!.trim(), service_track: track, formsSent: result.sent });
  return result;
}

/**
 * Builds and sends the forms email. Does NOT check payment: only call it after payment is verified
 * (sendOnboardingForms does) or from an offline test script.
 */
export async function deliverFormsEmail(input: SendFormsInput): Promise<SendFormsResult> {
  if (!isValidEmail(input.email)) return { ok: false, error: 'A valid client email is required.' };
  const track = normalizeTrack(input.service_track);
  const isKids = input.is_childrens_book === true || input.is_childrens_book === 'true';
  const all = formsForTrack(track, isKids);
  const forms = all.filter((f) => f.url);
  const skipped = all.filter((f) => !f.url).map((f) => f.title);
  if (!forms.length) return { ok: true, sent: [], skipped };

  const identity = await resolveEmailIdentity();
  const name = input.name?.trim() || '';
  const res = await sendBrandedEmail({
    identity,
    to: input.email!.trim(),
    subject: FORMS_SUBJECT,
    html: renderFormsHtml(name, forms, identity),
    text: renderFormsText(name, forms, identity),
  });
  return res.ok ? { ok: true, sent: forms.map((f) => f.title), skipped } : { ok: false, error: res.error };
}
