import dns from 'dns';
import { PhoneNumberUtil, PhoneNumberFormat } from 'google-libphonenumber';

const phoneUtil = PhoneNumberUtil.getInstance();

export interface LeadValidationResult {
  isValid: boolean;
  emailValid: boolean;
  phoneValid: boolean;
  cleanName?: string;
  cleanEmail?: string;
  cleanPhone?: string;
  errors: string[];
}

const DISPOSABLE_OR_DUMMY_DOMAINS = new Set([
  'test.com',
  'example.com',
  'example.org',
  'example.net',
  'fake.com',
  'dummy.com',
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'sharklasers.com',
  'throwawaymail.com',
  'yopmail.com',
  'trashmail.com',
]);

const PLACEHOLDER_USERNAMES = new Set([
  'abc',
  'xyz',
  'test',
  'testing',
  'fake',
  'dummy',
  'none',
  'noemail',
  'asdf',
  'qwerty',
  'sample',
  'example',
  'user',
  'admin',
  'null',
  'na',
  'n/a',
]);

const DUMMY_USERNAME_PATTERN = /^(test|testing|fake|dummy|none|noemail|asdf|qwerty|sample|example|user|admin|null|na|abc|xyz)\d*$/i;

/**
 * Validates an email address syntax, placeholder usernames, disposable domains,
 * and performs a live DNS MX record lookup.
 */
export async function validateEmail(emailRaw?: string): Promise<{ isValid: boolean; error?: string; cleanEmail?: string }> {
  if (!emailRaw || typeof emailRaw !== 'string') {
    return { isValid: false, error: 'Email address was not provided.' };
  }

  const email = emailRaw.trim().toLowerCase();

  // Basic RFC regex
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(email)) {
    return { isValid: false, error: `"${emailRaw.trim()}" is not a complete or valid email address.` };
  }

  const [username, domain] = email.split('@');

  // Never accept single-letter or short usernames (e.g., k@gmail.com, a@..., xy@...)
  if (username.length < 3) {
    return { isValid: false, error: `"${email}" is invalid. Email usernames cannot be a single letter or less than 3 characters.` };
  }

  // Gmail strict policy: personal Gmail addresses must have at least 6 characters
  if ((domain === 'gmail.com' || domain === 'googlemail.com') && username.length < 6) {
    return { isValid: false, error: `"${email}" is invalid. Gmail usernames must be at least 6 characters long.` };
  }

  // Check placeholder usernames (exact or pattern like test1234, abc99)
  if (PLACEHOLDER_USERNAMES.has(username) || DUMMY_USERNAME_PATTERN.test(username)) {
    return { isValid: false, error: `"${username}" appears to be a placeholder or test username. Please provide your real, active email address.` };
  }

  // Check known dummy/disposable domains
  if (DISPOSABLE_OR_DUMMY_DOMAINS.has(domain)) {
    return { isValid: false, error: `"${domain}" is a test or temporary domain. Please provide an active personal or business email.` };
  }

  // Real DNS MX record resolution to check if domain actually receives email
  try {
    const mxRecords = await Promise.race([
      dns.promises.resolveMx(domain),
      new Promise<dns.MxRecord[]>((_, reject) =>
        setTimeout(() => reject(new Error('DNS Timeout')), 2000)
      ),
    ]);

    if (!mxRecords || mxRecords.length === 0) {
      return { isValid: false, error: `The domain "${domain}" does not have valid mail exchange (MX) servers.` };
    }
  } catch (err: any) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA') {
      return { isValid: false, error: `The email domain "@${domain}" does not exist or cannot receive emails.` };
    }
    const commonDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com'];
    if (!commonDomains.includes(domain) && err.message !== 'DNS Timeout') {
      return { isValid: false, error: `Could not verify mail servers for "@${domain}".` };
    }
  }

  return { isValid: true, cleanEmail: email };
}

/**
 * Validates a phone number: length, E.164 / US format, and anti-spam / dummy pattern detection.
 */
export function validatePhone(phoneRaw?: string): { isValid: boolean; error?: string; cleanPhone?: string } {
  if (!phoneRaw || typeof phoneRaw !== 'string') {
    return { isValid: false, error: 'Phone number was not provided.' };
  }

  const raw = phoneRaw.trim();

  // Basic check for obvious repeated strings or mashing before parsing
  const digitsOnly = raw.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(digitsOnly)) {
    return { isValid: false, error: 'Phone number consists of repeated identical digits.' };
  }
  const sequentialAscending = '01234567890123456789';
  const sequentialDescending = '98765432109876543210';
  if (digitsOnly.length > 0 && (sequentialAscending.includes(digitsOnly) || sequentialDescending.includes(digitsOnly))) {
    return { isValid: false, error: 'Phone number is a sequential test sequence.' };
  }

  try {
    // Parse using US as default region
    let number;
    if (digitsOnly.length === 10) {
      number = phoneUtil.parseAndKeepRawInput(digitsOnly, 'US');
    } else {
      number = phoneUtil.parseAndKeepRawInput(raw, 'US');
    }
    let isValid = phoneUtil.isValidNumber(number);
    if (!isValid && digitsOnly.length === 10) {
      number = phoneUtil.parseAndKeepRawInput(digitsOnly, 'US');
      isValid = phoneUtil.isValidNumber(number);
    }
    if (!isValid) {
      return { isValid: false, error: 'Please provide a valid phone number with area code or country code.' };
    }

    // Format in E164 for a clean standard string (e.g. +19098765422 or +447911123456)
    const cleanPhone = phoneUtil.format(number, PhoneNumberFormat.E164);
    
    return { isValid: true, cleanPhone };
  } catch (error: any) {
    return { isValid: false, error: `Invalid phone number format: ${error.message || 'Could not parse number'}` };
  }
}

/**
 * Strict outbound phone validator for immediate live telephony:
 * - Must be valid E.164 formatted US/Canada number starting with +1
 * - Total length: +1 + 10 digits = 12 characters (e.g. +14045550199)
 * - Area code cannot start with 0 or 1
 * - Exchange code cannot start with 0 or 1
 * - STRICT BLOCK: 900 (pay-per-call / premium rate)
 * - STRICT BLOCK: 976 (premium pay-per-call)
 * - STRICT BLOCK: 500, 521, 522, 533, 544, 566, 577, 588 (personal communication services)
 * - STRICT BLOCK: 700 (interexchange carrier services)
 * - STRICT BLOCK: Toll-free numbers (800, 888, 877, 866, 855, 844, 833) to prevent loop dialing
 * - STRICT BLOCK: N11 service codes (211, 311, 411, 511, 611, 711, 811, 911)
 * - STRICT BLOCK: Non-US/Canada international numbers (e.g. +44, +92, +61)
 */
export function validateNorthAmericanOutboundPhone(phoneRaw?: string): {
  isValid: boolean;
  error?: string;
  cleanPhone?: string;
  isRestricted?: boolean;
} {
  const baseValidation = validatePhone(phoneRaw);
  if (!baseValidation.isValid || !baseValidation.cleanPhone) {
    return {
      isValid: false,
      error: baseValidation.error || 'Please provide a valid 10-digit phone number with area code.',
    };
  }

  const clean = baseValidation.cleanPhone;

  // 1. Strict +1 (US & Canada) Country Code Check
  if (!clean.startsWith('+1') || clean.length !== 12) {
    return {
      isValid: false,
      isRestricted: true,
      error: 'Immediate outbound voice calls are currently available for US and Canada (+1) phone numbers. For international authors, we are happy to connect right here in chat or schedule a dedicated consultation.',
    };
  }

  // Extract Area Code (digits 2..5) and Exchange Code (digits 5..8)
  const areaCode = clean.slice(2, 5);
  const exchangeCode = clean.slice(5, 8);

  // NANP rule: Area code and exchange code cannot start with 0 or 1
  if (/^[01]/.test(areaCode) || /^[01]/.test(exchangeCode)) {
    return {
      isValid: false,
      error: 'Invalid North American phone number: area code and exchange code cannot begin with 0 or 1.',
    };
  }

  // 2. Strict Premium Rate & Toll-Fraud Blocks
  const premiumAreaCodes = new Set(['900', '976', '700', '500', '521', '522', '533', '544', '566', '577', '588']);
  if (premiumAreaCodes.has(areaCode) || exchangeCode === '976') {
    return {
      isValid: false,
      isRestricted: true,
      error: 'Automated calls cannot be placed to premium-rate, pay-per-call, or special carrier numbers (such as 1-900). Please provide a standard direct line.',
    };
  }

  // 3. Toll-Free Numbers Block (cannot dial outbound sales calls to toll-free IVRs)
  const tollFreeAreaCodes = new Set(['800', '888', '877', '866', '855', '844', '833']);
  if (tollFreeAreaCodes.has(areaCode)) {
    return {
      isValid: false,
      isRestricted: true,
      error: 'Automated calls cannot be placed to toll-free numbers (800/888/877/866/855/844/833). Please share a direct mobile or landline number.',
    };
  }

  // 4. Emergency & Special Service N11 Codes (e.g. 911, 411, 611)
  if (areaCode.endsWith('11') || exchangeCode.endsWith('11')) {
    return {
      isValid: false,
      isRestricted: true,
      error: 'Automated calls cannot be placed to service codes (N11). Please provide a valid personal phone number.',
    };
  }

  // 5. Reserved fictional numbers (555-0100 through 555-0199)
  if (exchangeCode === '555' && /^01\d{2}$/.test(clean.slice(8, 12))) {
    return {
      isValid: false,
      error: 'The provided number is a reserved fictional/test telephone number.',
    };
  }

  return { isValid: true, cleanPhone: clean };
}

/**
 * Combined lead validator
 */
export async function validateLeadContact(input: {
  name?: string;
  email?: string;
  phone?: string;
}): Promise<LeadValidationResult> {
  const errors: string[] = [];

  let emailValid = true;
  let cleanEmail: string | undefined = undefined;

  // Email is optional for creating leads. Validate syntax/MX only if provided.
  if (input.email && input.email.trim().length > 0) {
    const emailRes = await validateEmail(input.email);
    emailValid = emailRes.isValid;
    cleanEmail = emailRes.cleanEmail;
    if (!emailRes.isValid && emailRes.error) {
      errors.push(emailRes.error);
    }
  }

  const phoneRes = validatePhone(input.phone);
  if (!phoneRes.isValid && phoneRes.error) {
    errors.push(phoneRes.error);
  }

  const cleanName = input.name ? input.name.trim() : undefined;
  if (!cleanName || cleanName.length < 2) {
    errors.push('Please provide the author\'s full name.');
  }

  const isValid = errors.length === 0;

  return {
    isValid,
    emailValid,
    phoneValid: phoneRes.isValid,
    cleanName,
    cleanEmail,
    cleanPhone: phoneRes.cleanPhone,
    errors,
  };
}

/**
 * Converts an E.164 or raw phone string to clean North American format: (XXX) XXX-XXXX
 */
export function formatDisplayPhoneNumber(rawPhone?: string): string {
  const cleaned = (rawPhone || '').replace(/\D/g, '');
  if (cleaned.length === 11 && cleaned.startsWith('1')) {
    return `(${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }
  if (cleaned.length === 10) {
    return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
  }
  const fallback = (rawPhone || process.env.ADVISOR_PHONE || process.env.AGENT_PHONE_NUMBER || '').trim();
  return fallback;
}
