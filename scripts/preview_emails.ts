/**
 * Renders every branded email to HTML files with the LIVE identity from the DB (active live-chat advisor,
 * number and mailboxes), so the design can be reviewed in a browser before anything is sent. Sends nothing.
 *
 * Usage: npx tsx scripts/preview_emails.ts [--out=<dir>] [--sample-identity] [--send=<email>]
 *   --sample-identity  skip the DB and use a fixed sample identity (offline)
 *   --send=<email>     also SEND each preview to that address (subject prefixed [TEST], no CC)
 *   --only=<a,b>       only previews whose file name contains one of these (e.g. --only=publishing)
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { EmailIdentity } from '../src/lib/mail/template';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    const key = t.slice(0, i).trim();
    if (!process.env[key]) process.env[key] = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, '');
  }
}
loadEnvFile(path.resolve('.env.local'));
loadEnvFile(path.resolve('.env'));

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
const OUT_DIR = arg('out') || path.join(os.tmpdir(), 'mph-email-previews');

type Preview = { file: string; title: string; render: (identity: EmailIdentity) => string | Promise<string> };

/** Every email on the shared kit, rendered by its REAL renderer with sample data (so previews match production). */
async function loadPreviews(): Promise<Preview[]> {
  const t = await import('../src/lib/mail/template');
  const { formsForTrack } = await import('../src/lib/onboardingFormsConfig');
  const { renderFormsHtml } = await import('../src/services/billing/onboardingForms.service');
  const { renderPayLinkHtml } = await import('../src/services/billing/payLinkEmail.service');
  const pub = await import('../src/lib/sendProposalEmail');
  const prices = pub.LIVE_DEFAULT_PROPOSAL_PRICES;
  const gw = await import('../src/lib/mail/proposals/ghostwritingProposal');
  const mkt = await import('../src/lib/mail/proposals/marketingProposal');
  const gwTier = (await import('../src/lib/ghostwritingPlans')).resolveGhostwritingTierConfig('amazon');
  const payLink = { to: 'roger@example.com', name: 'Roger Hayes', plan: 'Nationwide Publishing Plan', amount: 999, payUrl: 'https://example.com/pay', invoiceNumber: 'MP-1046' };
  return [
    {
      file: 'publishing-all-plans.html',
      title: 'Publishing proposal, all plans',
      render: (id) => pub.generateExecutiveProposalHtml('Roger Hayes', 'MPH-PREVIEW', true, prices, undefined, undefined, undefined, id),
    },
    {
      file: 'publishing-single-plan.html',
      title: 'Publishing proposal, single plan (Nationwide)',
      render: (id) => pub.generateSinglePlanProposalHtml('Roger Hayes', 'MPH-PREVIEW', 'nationwide', prices.nationwide, true, undefined, undefined, undefined, undefined, id),
    },
    {
      file: 'ghostwriting.html',
      title: 'Ghostwriting proposal (Amazon tier)',
      render: (id) => gw.renderGhostwritingProposalEmail({ identity: id, clientName: 'Roger Hayes', refId: 'MPH-GW-PREVIEW', tier: gwTier, price: gwTier.defaultPrice, priceVisible: true }),
    },
    {
      file: 'marketing-all.html',
      title: 'Marketing proposal, all plans',
      render: (id) => mkt.renderMarketingProposalEmail({ identity: id, clientName: 'Roger Hayes', refId: 'MPH-MKT-PREVIEW', planType: 'all', priceVisible: true }),
    },
    {
      file: 'marketing-single.html',
      title: 'Marketing proposal, single plan (3 months)',
      render: (id) => mkt.renderMarketingProposalEmail({ identity: id, clientName: 'Roger Hayes', refId: 'MPH-MKT-PREVIEW', planType: 'three_month', priceVisible: true }),
    },
    { file: 'payment-link.html', title: 'Payment link', render: (id) => renderPayLinkHtml(payLink, id) },
    { file: 'payment-link-paypal.html', title: 'Payment link (PayPal chosen)', render: (id) => renderPayLinkHtml({ ...payLink, paymentChoice: 'paypal' }, id) },
    { file: 'onboarding-forms.html', title: 'Onboarding forms', render: (id) => renderFormsHtml('Roger Hayes', formsForTrack('publishing'), id) },
    {
      file: 'kit-showcase.html',
      title: 'Kit showcase (every block)',
      render: (identity) =>
        t.renderEmailShell({
          identity,
          title: 'Kit showcase',
          previewLine: 'Every building block of the shared email layout.',
          footerRef: 'Ref: #PREVIEW',
          body: [
            t.greeting('Roger Hayes'),
            t.paragraph('This preview shows every building block of the shared email layout with the live identity.'),
            t.detailsBox([['Plan', 'Nationwide Publishing Plan'], ['Amount due now', '$5.00']], true),
            t.button('https://example.com/pay', 'Pay securely'),
            t.steps('Numbered steps', [{ title: 'First.', desc: 'Short description.' }, { title: 'Second.', desc: 'Short description.' }]),
            t.highlightBox('Highlight box', ['First point.', 'Second point.']),
            t.sectionBox('Section box', t.bulletList(['Item one', 'Item two'])),
            t.linkItem('Link item', 'Short description of the link.', 'https://example.com', 'Open'),
            t.note('A small note.'),
            t.callButton(identity),
            t.signature(identity),
          ].join('\n'),
        }),
    },
  ];
}

async function resolveIdentity(): Promise<EmailIdentity> {
  const { buildEmailIdentity, resolveEmailIdentity } = await import('../src/services/mail/emailIdentity.service');
  if (process.argv.includes('--sample-identity')) {
    return buildEmailIdentity({ advisorName: 'Alex', advisorPhone: '+19724309144', advisorEmail: 'alex@example.com', ccEmail: '' });
  }
  return resolveEmailIdentity();
}

async function main() {
  const identity = await resolveIdentity();
  console.log('Identity:', JSON.stringify(identity));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const only = arg('only')?.split(',').map((s) => s.trim()).filter(Boolean);
  const previews = (await loadPreviews()).filter((p) => !only?.length || only.some((o) => p.file.includes(o)));
  const links: string[] = [];
  const sendTo = arg('send');
  const { sendBrandedEmail } = await import('../src/services/mail/sendBrandedEmail');
  for (const p of previews) {
    const html = await p.render(identity);
    fs.writeFileSync(path.join(OUT_DIR, p.file), html, 'utf8');
    links.push(`<li><a href="${p.file}">${p.title}</a></li>`);
    console.log(`Wrote ${path.join(OUT_DIR, p.file)}`);
    if (!sendTo) continue;
    const res = await sendBrandedEmail({ identity, to: sendTo, cc: '', subject: `[TEST] Email template preview - ${p.title}`, html });
    console.log(res.ok ? `Sent to ${sendTo} (${res.messageId})` : `Send FAILED: ${res.error}`);
  }
  const index = `<!DOCTYPE html><meta charset="utf-8"><title>Email previews</title><h1>Email previews</h1><p>Sender: ${identity.senderName}</p><ul>${links.join('')}</ul>`;
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), index, 'utf8');
  console.log(`Index: ${path.join(OUT_DIR, 'index.html')}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
