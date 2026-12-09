/**
 * Real (un-mocked) integration test of the billing tool chain:
 *   create-invoice (+ pay-link email) -> Processing Secure status -> onboarding-forms gates.
 *
 * Usage:
 *   npx tsx scripts/e2e_payment_chain.ts [--base=http://localhost:3000] [--email=ai.3knots@gmail.com]
 *        [--amount=1] [--paid-token=<share_token> --paid-email=<email on that invoice>]
 *
 * Without --paid-token the "forms after payment" step is skipped (an invoice must really be paid first).
 * Sends REAL emails to --email, so keep it a mailbox you own.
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

const arg = (name: string, fallback = '') =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') || fallback;

const BASE = arg('base', 'http://localhost:3000');
const EMAIL = arg('email', 'ai.3knots@gmail.com');
const AMOUNT = Number(arg('amount', '1'));
const PAID_TOKEN = arg('paid-token');
const PAID_EMAIL = arg('paid-email');
const SECRET = process.env.TOOL_SHARED_SECRET || '';

let passed = 0;
let failed = 0;
function check(ok: boolean, label: string, detail?: unknown) {
  ok ? passed++ : failed++;
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}${detail !== undefined ? ` -> ${JSON.stringify(detail)}` : ''}`);
}

async function post(route: string, body: object, secret: string | null = SECRET) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret !== null) headers['x-tool-secret'] = secret;
  const res = await fetch(`${BASE}/api/tools/${route}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json().catch(() => ({})) as any };
}

async function psStatus(token: string) {
  const res = await fetch(`https://processing-secure.com/api/invoice-status?token=${token}`, {
    headers: { Authorization: `Bearer ${process.env.PS_API_KEY}` },
  });
  return (await res.json().catch(() => ({}))) as any;
}

async function stepAuth() {
  console.log('\n1. Route auth');
  check((await post('create-invoice', {}, null)).status === 401, 'create-invoice rejects missing secret');
  check((await post('send-onboarding-forms', {}, 'wrong')).status === 401, 'send-onboarding-forms rejects wrong secret');
}

async function stepCreateInvoice(): Promise<string | null> {
  console.log('\n2. Create invoice + pay-link email');
  const bad = await post('create-invoice', { name: 'Roger Hayes', email: 'not-an-email', plan: 'Nationwide', amount: AMOUNT });
  check(bad.data.ok === false, 'rejects invalid email', bad.data.error);
  const huge = await post('create-invoice', { name: 'Roger Hayes', email: EMAIL, plan: 'Nationwide', amount: 999999 });
  check(huge.data.ok === false, 'rejects amount above the cap', huge.data.error);

  const plan = `E2E-CHAIN-${Date.now()}`;
  const res = await post('create-invoice', { name: 'Roger Hayes', email: EMAIL, plan, amount: AMOUNT });
  check(res.data.ok === true && !!res.data.pay_url, 'creates invoice and returns pay_url', res.data.invoice_number);
  check(res.data.email_sent === true, `pay link emailed to ${EMAIL}`);
  check(/^[a-f0-9]{32}$/.test(res.data.share_token || ''), 'returns a 32-char share_token');
  const dup = await post('create-invoice', { name: 'Roger Hayes', email: EMAIL, plan, amount: AMOUNT });
  check(dup.data.duplicate === true && dup.data.share_token === res.data.share_token, 'duplicate within window reuses invoice');
  return res.data.share_token || null;
}

async function stepUnpaidGates(token: string) {
  console.log('\n3. Payment status + forms gates (unpaid invoice)');
  const st = await psStatus(token);
  check(st.paid === false && st.status === 'pending', 'Processing Secure reports pending/unpaid', st.status);
  const blocked = await post('send-onboarding-forms', { name: 'Roger', email: EMAIL, share_token: token, service_track: 'publishing' });
  check(blocked.data.ok === false && /not confirmed/i.test(blocked.data.error || ''), 'forms BLOCKED while unpaid', blocked.data.error);
}

async function stepPaidGates() {
  console.log('\n4. Forms after payment');
  if (!PAID_TOKEN || !PAID_EMAIL) return console.log('  [SKIP] pass --paid-token and --paid-email (an invoice you have really paid)');
  const wrong = await post('send-onboarding-forms', { email: EMAIL === PAID_EMAIL ? 'someone.else@example.com' : EMAIL, share_token: PAID_TOKEN, service_track: 'publishing' });
  check(wrong.data.ok === false && /does not belong/i.test(wrong.data.error || ''), 'forms BLOCKED when paid invoice belongs to a different email', wrong.data.error);
  const ok = await post('send-onboarding-forms', { name: 'Roger', email: PAID_EMAIL, share_token: PAID_TOKEN, service_track: 'publishing', is_childrens_book: 'false' });
  check(ok.data.ok === true && (ok.data.sent?.length ?? 0) > 0, `forms sent to ${PAID_EMAIL}`, ok.data.sent);
  console.log(`  [INFO] skipped (no URL yet): ${JSON.stringify(ok.data.skipped || [])}`);
}

async function main() {
  if (!SECRET || !process.env.PS_API_KEY) throw new Error('TOOL_SHARED_SECRET and PS_API_KEY must be in .env');
  console.log(`Payment chain E2E -> ${BASE} | email=${EMAIL} | amount=${AMOUNT}`);
  await stepAuth();
  const token = await stepCreateInvoice();
  if (token) await stepUnpaidGates(token);
  await stepPaidGates();
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
