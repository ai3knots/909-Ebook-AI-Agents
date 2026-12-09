/**
 * Sends the onboarding-forms email directly, ASSUMING payment is already done (no payment check).
 * Offline test only: the production route /api/tools/send-onboarding-forms still gates on a paid invoice.
 *
 * Usage: npx tsx scripts/send_forms_preview.ts [--email=ai.3knots@gmail.com] [--name="Roger Hayes"]
 *        [--track=publishing|ghostwriting|audiobook|marketing] [--kids=true]
 */
import fs from 'fs';
import path from 'path';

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

const arg = (name: string, fallback: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') || fallback;

async function main() {
  const { deliverFormsEmail } = await import('../src/services/billing/onboardingForms.service');
  const input = {
    email: arg('email', 'ai.3knots@gmail.com'),
    name: arg('name', 'Roger Hayes'),
    service_track: arg('track', 'publishing'),
    is_childrens_book: arg('kids', 'false'),
  };
  console.log('Sending forms email (payment assumed done):', input);
  const result = await deliverFormsEmail(input);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
