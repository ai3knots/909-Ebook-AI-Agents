import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import connectDB from '@/lib/mongodb';
import Lead from '@/models/Lead';
import { validatePhone } from '@/lib/leadValidator';
import { LIVE_CHAT_ADVISOR } from '@/lib/liveChatAdvisorConfig';
import { autoLinkExistingChatToLead } from '@/lib/leadChatLookup';
import {
  AUTHORIZED_SIGNUP_DOMAINS,
  buildSignupCorsHeaders,
  validateSignupRequestOrigin,
} from '@/lib/signupOrigin';
import { applyPpcCallPolicy, resolvePpcStamp } from '@/services/lead/ppcCallPolicy.service';
import { notifyHumanCallbackLead } from '@/services/lead/humanHandoff.service';
import { parseExplicitBrandParam, resolveRequestBrand } from '@/services/brand/resolveRequestBrand';
import { BRAND_KEYS, getBrand } from '@/lib/brands';

export const dynamic = 'force-dynamic';

export async function OPTIONS(req: NextRequest) {
  const originCheck = validateSignupRequestOrigin(req.headers);
  const headers = buildSignupCorsHeaders(req.headers);
  if (!originCheck.allowed) {
    return NextResponse.json(
      { success: false, error: originCheck.reason || 'Origin not allowed' },
      { status: 403, headers }
    );
  }
  return new NextResponse(null, { status: 204, headers });
}

export async function GET(req: NextRequest) {
  const originCheck = validateSignupRequestOrigin(req.headers);
  const headers = buildSignupCorsHeaders(req.headers);
  if (!originCheck.allowed) {
    return NextResponse.json(
      { success: false, error: originCheck.reason || 'Origin not allowed' },
      { status: 403, headers }
    );
  }
  return NextResponse.json(
    {
      success: true,
      endpoint: '/api/leads/signup',
      method: 'POST',
      authorizedDomains: AUTHORIZED_SIGNUP_DOMAINS,
      fields: {
        fullName: 'string (or firstName + lastName)',
        phoneNumber: 'string (E.164 or local with countryCode)',
        email: 'string (optional)',
        message: 'string (optional)',
        consent: 'boolean (optional SMS/Email opt-in checkbox)',
        bookTopic: 'string (optional)',
        writingStage: 'string (optional)',
        formName: 'string (optional)',
        pageUrl: 'string (optional)',
        widgetMode: "'ai' | 'human' (optional; the widget the page loaded, else the live Widget Controller mode is used)",
        brand: `'${BRAND_KEYS.join("' | '")}' (optional; body field or ?brand= query. mph = Marketing And Publishing House, mps = Marketing And Publishing Studio. When omitted, the brand comes from the page/origin domain)`,
      },
    },
    { headers }
  );
}

async function parseRequestBody(req: NextRequest): Promise<Record<string, any>> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('application/json')) {
    return (await req.json().catch(() => ({}))) || {};
  }

  if (
    contentType.includes('multipart/form-data') ||
    contentType.includes('application/x-www-form-urlencoded')
  ) {
    const formData = await req.formData();
    const out: Record<string, any> = {};
    formData.forEach((value, key) => {
      if (typeof value === 'string') {
        out[key] = value;
      }
    });
    return out;
  }

  const rawText = await req.text().catch(() => '');
  if (rawText.trim().startsWith('{')) {
    return JSON.parse(rawText);
  }
  return {};
}

function parseBooleanFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') {
    return ['true', '1', 'yes', 'on', 'checked'].includes(val.trim().toLowerCase());
  }
  return false;
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Author', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

export async function POST(req: NextRequest) {
  const originCheck = validateSignupRequestOrigin(req.headers);
  const headers = buildSignupCorsHeaders(req.headers);

  if (!originCheck.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: originCheck.reason || 'Forbidden: origin not authorized.',
      },
      { status: 403, headers }
    );
  }

  try {
    // Optional API Key enforcement for server-to-server calls (browser submissions from
    // authorized Marketing & Publishing House origins are validated via Origin allowlist)
    const configuredApiKey = process.env.SIGNUP_LEAD_API_KEY?.trim();
    if (configuredApiKey && !originCheck.matchedOrigin) {
      const providedKey =
        req.headers.get('x-api-key')?.trim() ||
        req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
        '';
      if (providedKey !== configuredApiKey) {
        return NextResponse.json(
          { success: false, error: 'Unauthorized: invalid API key.' },
          { status: 401, headers }
        );
      }
    }

    const body = await parseRequestBody(req);

    // Honeypot anti-spam trap (common hidden fields bots fill)
    if (body._gotcha || body.honeypot) {
      return NextResponse.json({ success: true, ignored: true }, { status: 200, headers });
    }

    // 1. Resolve Name
    const rawFullName = String(
      body.fullName || body.full_name || body.name || ''
    ).trim();
    const rawFirst = String(body.firstName || body.first_name || '').trim();
    const rawLast = String(body.lastName || body.last_name || '').trim();

    let firstName = rawFirst;
    let lastName = rawLast;
    let displayFullName = rawFullName || `${rawFirst} ${rawLast}`.trim();

    if (!firstName && rawFullName) {
      const split = splitFullName(rawFullName);
      firstName = split.firstName;
      lastName = lastName || split.lastName;
    }

    if (!firstName) {
      return NextResponse.json(
        { success: false, error: 'Full Name (or firstName) is required.' },
        { status: 400, headers }
      );
    }

    // 2. Resolve & Validate Phone Number
    const countryCode = String(body.countryCode || body.country_code || body.dialCode || '').trim();
    let rawPhone = String(
      body.phoneNumber || body.phone || body.phone_number || body.mobile || ''
    ).trim();

    if (countryCode && rawPhone && !rawPhone.startsWith('+')) {
      const cleanDial = countryCode.startsWith('+') ? countryCode : `+${countryCode.replace(/\D/g, '')}`;
      rawPhone = `${cleanDial}${rawPhone.replace(/^0+/, '')}`;
    }

    if (!rawPhone) {
      return NextResponse.json(
        { success: false, error: 'Phone Number is required.' },
        { status: 400, headers }
      );
    }

    const phoneValidation = validatePhone(rawPhone);
    const digitsOnly = rawPhone.replace(/\D/g, '');
    if (!phoneValidation.isValid && digitsOnly.length < 7) {
      return NextResponse.json(
        {
          success: false,
          error: phoneValidation.error || 'Please provide a valid phone number.',
        },
        { status: 400, headers }
      );
    }

    const cleanPhone =
      phoneValidation.cleanPhone ||
      (rawPhone.startsWith('+') ? `+${digitsOnly}` : `+${digitsOnly}`);

    // 3. Resolve & Validate Email (optional on schema, validated if provided)
    const rawEmail = String(
      body.email || body.emailAddress || body.email_address || ''
    )
      .trim()
      .toLowerCase();

    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return NextResponse.json(
        { success: false, error: 'Please provide a valid email address.' },
        { status: 400, headers }
      );
    }

    // 4. Message, Book Topic & Consent
    const rawMessage = String(
      body.message || body.context || body.notes || body.comments || body.inquiry || ''
    ).trim();
    const bookTopic = String(body.bookTopic || body.book_topic || body.subject || '').trim();
    const writingStage = String(body.writingStage || body.writing_stage || '').trim();
    const consentAccepted = parseBooleanFlag(
      body.consent ?? body.smsConsent ?? body.marketingConsent ?? body.agreedToTerms ?? body.terms
    );
    const formName = String(body.formName || body.form_name || 'Website Sign Up Form').trim();
    const pageUrl = String(body.pageUrl || body.page_url || req.headers.get('referer') || '').trim();
    // Explicit `brand` ("mph" | "mps", body or ?brand=) wins; otherwise the page/origin domain decides.
    const brandParam = parseExplicitBrandParam(body.brand ?? req.nextUrl.searchParams.get('brand'));
    if (brandParam.kind === 'invalid') {
      return NextResponse.json(
        { success: false, error: `Invalid brand "${brandParam.value}". Use one of: ${BRAND_KEYS.join(', ')}.` },
        { status: 400, headers }
      );
    }
    const brand = getBrand(
      brandParam.kind === 'valid' ? brandParam.brand : resolveRequestBrand({ request: req, pageUrl })
    );
    // Lead-only brands are called back by a person, never by the AI.
    const autoCall = brand.capabilities.aiCallOnSignup && parseBooleanFlag(body.autoCall);

    await connectDB();
    const ppcStamp = await resolvePpcStamp(body.widgetMode || body.widget_mode);

    const contextSummary = rawMessage || 'Submitted inquiry via Website Sign Up form.';

    const lead = await Lead.create({
      firstName,
      lastName,
      phoneNumber: cleanPhone,
      email: rawEmail || undefined,
      context: contextSummary,
      bookTopic: bookTopic || undefined,
      writingStage: writingStage || undefined,
      source: 'Website Sign Up',
      leadSource: 'signup_form',
      brand: brand.key,
      ppcOrigin: ppcStamp.ppcOrigin,
      widgetModeAtCapture: ppcStamp.widgetModeAtCapture,
      callType: autoCall ? 'auto' : 'manual',
      status: 'new',
      callStatus: 'pending',
      signupMetadata: {
        fullName: displayFullName,
        message: rawMessage || undefined,
        consentAccepted,
        consentAcceptedAt: consentAccepted ? new Date() : undefined,
        formName,
        pageUrl: pageUrl || undefined,
      },
    });

    await autoLinkExistingChatToLead({
      leadId: lead._id,
      phoneNumber: cleanPhone,
      email: rawEmail,
    });

    // Optional instant outbound call ONLY if caller explicitly requests autoCall: true
    if (autoCall) {
      try {
        const { getActiveChatToCallCredentials } = await import(
          '@/actions/chatToCallConfig.actions'
        );
        const { initiateChatToCall } = await import('@/lib/chatToCall');

        const activeCreds = await getActiveChatToCallCredentials('live');
        const agentId = activeCreds.agentId;
        const agentPhoneNumberId = activeCreds.agentPhoneNumberId;

        if (agentId && agentPhoneNumberId) {
          await initiateChatToCall({
            sessionId: `signup_${lead._id.toString()}`,
            leadId: lead._id.toString(),
            phoneNumber: lead.phoneNumber,
            fullName: displayFullName || firstName,
            email: lead.email,
            bookTopic: lead.bookTopic,
            writingStage: lead.writingStage,
            callReason: contextSummary,
            agentId,
            agentPhoneNumberId,
            channel: 'live',
            advisorName: LIVE_CHAT_ADVISOR.name,
            advisorPersona: LIVE_CHAT_ADVISOR.persona,
            triggerSource: 'signup_form_auto_call',
          });
        }
      } catch (callErr) {
        console.error('[SignUpLead API] Optional autoCall failed:', callErr);
      }
    } else if (brand.chat.mode === 'lead_only') {
      await notifyHumanCallbackLead({
        leadId: lead._id.toString(),
        brand: brand.key,
        fullName: displayFullName || firstName,
        phone: lead.phoneNumber,
        email: lead.email,
        bookTopic: lead.bookTopic,
      }).catch((notifyErr) => console.error('[SignUpLead API] Human hand-off notice failed:', notifyErr));
    } else {
      // Human PPC → AI call now (inside calling hours); Bot PPC → tag only.
      await applyPpcCallPolicy(lead).catch((policyErr) =>
        console.error('[SignUpLead API] PPC call policy failed:', policyErr)
      );
    }

    try {
      revalidatePath('/signup-leads');
      revalidatePath('/leads');
    } catch {}

    return NextResponse.json(
      {
        success: true,
        leadId: String(lead._id),
        brand: brand.key,
        message: 'Lead signed up successfully.',
        lead: {
          id: String(lead._id),
          fullName: displayFullName,
          phoneNumber: cleanPhone,
          email: rawEmail || null,
          source: lead.source,
          leadSource: lead.leadSource,
          ppcOrigin: lead.ppcOrigin,
        },
      },
      { status: 201, headers }
    );
  } catch (error: any) {
    console.error('[SignUpLead API Error]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to submit lead.' },
      { status: 500, headers }
    );
  }
}

