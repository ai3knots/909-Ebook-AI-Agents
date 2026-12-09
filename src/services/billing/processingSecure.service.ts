import { getErrorMessage, isValidEmail } from '@/lib/shared';
import { formatUsd, MIN_PART_PAYMENT_USD, partPaymentTotal } from '@/lib/partPayment';
import { PAYMENT_CHOICE_LABEL, PAYMENT_METHODS, normalizePaymentChoice, type PaymentChoice } from '@/lib/paymentMethodsConfig';

const PS_BASE_URL = process.env.PS_BASE_URL || 'https://processing-secure.com';
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const DEFAULT_MAX_AMOUNT_USD = 10000;
const PS_TIMEOUT_MS = 8000;
/** Billing API wording for "this method cannot be used", as opposed to an outage or a bad request. */
const METHOD_REFUSED = /(payment|method).*(not available|unavailable|not allowed|not supported)/i;

export interface CreateInvoiceInput {
  /** Full plan price, sent only when `amount` is a part payment of it. */
  total_amount?: string | number;
  name?: string;
  email?: string;
  phone?: string;
  plan?: string;
  amount?: number | string;
  /** One of PAYMENT_METHODS; the pay page offers only that method. */
  payment_choice?: string;
  service_track?: string;
}

export interface InvoiceResult {
  ok: boolean;
  error?: string;
  duplicate?: boolean;
  pay_url?: string;
  share_token?: string;
  invoice_number?: string;
  amount?: number;
  payment_choice?: PaymentChoice;
  /** The chosen method cannot be used; another method may still work. */
  method_refused?: boolean;
}

const recentInvoices = new Map<string, { at: number; result: InvoiceResult }>();

function authHeaders(): Record<string, string> {
  const key = process.env.PS_API_KEY;
  if (!key) throw new Error('PS_API_KEY is not configured.');
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

/** fetch with a hard timeout so a slow billing API can never stall a live call. */
function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(PS_TIMEOUT_MS) });
}

function validateInput(input: CreateInvoiceInput): { error?: string; amount: number } {
  const amount = Number(input.amount);
  const max = Number(process.env.PS_MAX_INVOICE_USD) || DEFAULT_MAX_AMOUNT_USD;
  if (!input.name?.trim()) return { error: 'Client name is required.', amount };
  if (!isValidEmail(input.email)) return { error: 'A valid client email is required.', amount };
  if (!input.plan?.trim()) return { error: 'Plan name is required.', amount };
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Amount must be greater than zero.', amount };
  if (amount > max) return { error: `Amount exceeds the allowed maximum of ${max}.`, amount };
  if (partPaymentTotal(input.total_amount, amount) && amount < MIN_PART_PAYMENT_USD) {
    return { error: `The smallest part payment is ${MIN_PART_PAYMENT_USD} dollars.`, amount };
  }
  if (input.payment_choice && !normalizePaymentChoice(input.payment_choice)) {
    return { error: `payment_choice must be one of: ${PAYMENT_METHODS.join(', ')}.`, amount };
  }
  return { amount };
}

function dedupeKey(input: CreateInvoiceInput, amount: number): string {
  const choice = normalizePaymentChoice(input.payment_choice) || 'any';
  return [input.email!.trim().toLowerCase(), input.plan!.trim().toLowerCase(), amount, choice].join('|');
}

const SERVICE_LABEL: Record<string, string> = { marketing: 'Marketing', ghostwriting: 'Ghostwriting', audiobook: 'Audiobook' };

function lineDescription(input: CreateInvoiceInput): string {
  const service = SERVICE_LABEL[String(input.service_track || '').toLowerCase()] || 'Publishing';
  const total = partPaymentTotal(input.total_amount, Number(input.amount));
  const part = total ? ` (part payment of ${formatUsd(total)} total)` : '';
  return `${input.plan!.trim()} - ${service} Services${part}`;
}

function buildPayload(input: CreateInvoiceInput, amount: number, choice: PaymentChoice | null) {
  return {
    client: { name: input.name!.trim(), email: input.email!.trim(), phone: input.phone?.trim() || '' },
    invoice: {
      currency: 'USD',
      due_days: 7,
      ...(choice ? { allowed_payment_methods: [choice] } : {}),
      items: [{ description: lineDescription(input), qty: 1, rate: amount }],
    },
  };
}

/**
 * Method keys that are ready right now (and, with an amount, can take that amount), or null when the list
 * cannot be read (PS then decides).
 */
export async function getUsableGateways(amount?: number): Promise<string[] | null> {
  try {
    const query = amount ? `?amount=${amount}` : '';
    const res = await fetchWithTimeout(`${PS_BASE_URL}/api/gateways${query}`, { headers: authHeaders(), cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    return res.ok && Array.isArray(data?.usable) ? data.usable : null;
  } catch {
    return null;
  }
}

/** Returns an error message when the chosen payment method cannot be offered right now. */
async function checkChoiceAvailable(choice: PaymentChoice | null, amount: number): Promise<string | null> {
  if (!choice) return null;
  const usable = await getUsableGateways(amount);
  if (usable && !usable.includes(choice)) {
    return `${PAYMENT_CHOICE_LABEL[choice]} payment is not available for this amount right now.`;
  }
  return null;
}

/** Creates (or reuses within a short window) a Processing Secure invoice. */
export async function createPaymentInvoice(input: CreateInvoiceInput): Promise<InvoiceResult> {
  const { error, amount } = validateInput(input);
  if (error) return { ok: false, error };

  const choice = normalizePaymentChoice(input.payment_choice);
  const unavailable = await checkChoiceAvailable(choice, amount);
  if (unavailable) return { ok: false, error: unavailable, method_refused: true, payment_choice: choice ?? undefined };

  const key = dedupeKey(input, amount);
  const cached = recentInvoices.get(key);
  if (cached && Date.now() - cached.at < DEDUPE_WINDOW_MS) return { ...cached.result, duplicate: true };

  try {
    const res = await fetchWithTimeout(`${PS_BASE_URL}/api/create-invoice`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(buildPayload(input, amount, choice)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      const message: string = data?.error || `Billing API returned ${res.status}.`;
      const refused = Boolean(choice) && METHOD_REFUSED.test(message);
      return { ok: false, error: message, method_refused: refused, payment_choice: choice ?? undefined };
    }

    const result: InvoiceResult = {
      ok: true,
      pay_url: data.invoice.pay_url,
      share_token: data.invoice.share_token,
      invoice_number: data.invoice.number,
      amount: data.invoice.total,
      payment_choice: choice ?? undefined,
    };
    recentInvoices.set(key, { at: Date.now(), result });
    return result;
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) };
  }
}

export interface InvoiceStatus {
  ok: boolean;
  paid: boolean;
  status?: string;
  clientEmail?: string;
  error?: string;
}

/** Looks up live payment status. Anything other than an explicit paid:true is treated as unpaid. */
export async function getInvoiceStatus(shareToken: string): Promise<InvoiceStatus> {
  if (!shareToken?.trim()) return { ok: false, paid: false, error: 'share_token is required.' };
  try {
    const url = `${PS_BASE_URL}/api/invoice-status?token=${encodeURIComponent(shareToken.trim())}`;
    const res = await fetchWithTimeout(url, { headers: authHeaders(), cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, paid: false, error: data?.error || `Billing API returned ${res.status}.` };
    }
    return {
      ok: true,
      paid: data.paid === true && data.status === 'paid',
      status: data.status,
      clientEmail: data.client?.email || data.invoice?.client_email || undefined,
    };
  } catch (err) {
    return { ok: false, paid: false, error: getErrorMessage(err) };
  }
}
