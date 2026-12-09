/**
 * Pure, client+server safe telephony failure classifier.
 * Interprets SIP status codes (e.g. 603, 486, 480, 404, 408, 5xx) combined with
 * outbound dial setup duration (dialDurationMs) to give clear CRM verdicts
 * without requiring external carrier credentials.
 */

export type CallFailureCategory =
  | 'carrier_spam_block'
  | 'client_declined'
  | 'busy'
  | 'no_answer'
  | 'invalid_number'
  | 'voicemail'
  | 'trunk_or_network'
  | 'unknown';

export interface CallFailureDiagnosis {
  sipCode: number | null;
  category: CallFailureCategory;
  badgeLabel: string;
  didRingGuess: 'likely_no_ring' | 'likely_rang' | 'unknown';
  verdict: string;
  recommendedAction: string;
  severity: 'danger' | 'warning' | 'info';
}

/** Threshold below which a SIP 603 Decline almost certainly happened before the phone rang. */
const INSTANT_REJECT_THRESHOLD_MS = 4500;

/**
 * Extracts a 3-digit SIP status code (4xx/5xx/6xx) from raw ElevenLabs / SIP error text.
 */
export function extractSipCode(errorText?: string | null): number | null {
  if (!errorText) return null;
  const text = String(errorText);

  const explicitSip = text.match(/\bSIP\s*[:#-]?\s*([456]\d{2})\b/i);
  if (explicitSip) return parseInt(explicitSip[1], 10);

  const dialFailed = text.match(/dial\s+failed\s+with\s+([456]\d{2})\b/i);
  if (dialFailed) return parseInt(dialFailed[1], 10);

  const statusMatch = text.match(/\b(403|404|408|480|484|486|487|500|502|503|504|600|603|604|606|607|608)\b/);
  if (statusMatch) return parseInt(statusMatch[1], 10);

  return null;
}

/**
 * Classifies a failed/unconnected call into an actionable CRM diagnosis.
 */
export function diagnoseCallFailure(input: {
  errorReason?: string | null;
  callSummary?: string | null;
  callOutcome?: string | null;
  sipCode?: number | null;
  dialDurationMs?: number | null;
  callDurationSecs?: number | null;
}): CallFailureDiagnosis {
  const combined = `${input.errorReason || ''} ${input.callSummary || ''} ${input.callOutcome || ''}`.trim();
  const lower = combined.toLowerCase();
  const sipCode = input.sipCode ?? extractSipCode(input.errorReason || input.callSummary);
  const dialMs = typeof input.dialDurationMs === 'number' && input.dialDurationMs > 0 ? input.dialDurationMs : null;
  const durationLabel = dialMs !== null ? ` (${(dialMs / 1000).toFixed(1)}s)` : '';

  // 1. SIP 603 / 607 / 608 — Decline / Unwanted / Rejected
  if (sipCode === 603 || sipCode === 607 || sipCode === 608 || /\b603\b|decline/i.test(lower)) {
    if (dialMs !== null && dialMs < INSTANT_REJECT_THRESHOLD_MS) {
      return {
        sipCode: sipCode ?? 603,
        category: 'carrier_spam_block',
        badgeLabel: `Carrier / Spam Block — Never Rang${durationLabel}`,
        didRingGuess: 'likely_no_ring',
        verdict: `Rejected instantly${durationLabel} with SIP ${sipCode ?? 603}. The client's carrier spam filter, call blocker, or DND likely blocked the call before it rang.`,
        recommendedAction:
          'Send a follow-up email with your direct number so the author can save it or call you back.',
        severity: 'danger',
      };
    }

    if (dialMs !== null && dialMs >= INSTANT_REJECT_THRESHOLD_MS) {
      return {
        sipCode: sipCode ?? 603,
        category: 'client_declined',
        badgeLabel: `Declined by Recipient / DND — Rang${durationLabel}`,
        didRingGuess: 'likely_rang',
        verdict: `Call rang for ~${(dialMs / 1000).toFixed(1)}s before returning SIP ${sipCode ?? 603} Decline. The recipient likely pressed Decline or sent the call away.`,
        recommendedAction:
          'Avoid immediate redial — send a polite email asking for a better time, or mark Dead if unresponsive.',
        severity: 'warning',
      };
    }

    // Historical 603 without recorded dialDurationMs
    return {
      sipCode: sipCode ?? 603,
      category: 'carrier_spam_block',
      badgeLabel: `SIP ${sipCode ?? 603} Decline (Carrier Block or Declined)`,
      didRingGuess: 'unknown',
      verdict: `Call ended with SIP ${sipCode ?? 603} Decline. Usually caused by carrier spam screening (phone never rang) or recipient pressing Decline / Do Not Disturb.`,
      recommendedAction:
        'Send a follow-up email with your direct number, or verify the phone number if multiple 603s repeat.',
      severity: 'warning',
    };
  }

  // 2. SIP 404 / 484 / 604 — Invalid / Unallocated / Non-existent Number
  if (
    sipCode === 404 ||
    sipCode === 484 ||
    sipCode === 604 ||
    /not found|invalid number|unallocated|does not exist|incomplete/i.test(lower)
  ) {
    return {
      sipCode: sipCode ?? 404,
      category: 'invalid_number',
      badgeLabel: `Invalid / Unreachable Number${sipCode ? ` (SIP ${sipCode})` : ''}`,
      didRingGuess: 'likely_no_ring',
      verdict: 'The carrier reported that this phone number is invalid, incomplete, or no longer in service.',
      recommendedAction: 'Confirm the phone number via email/chat or mark this lead Dead.',
      severity: 'danger',
    };
  }

  // 3. SIP 486 / 600 — Busy
  if (sipCode === 486 || sipCode === 600 || /\bbusy\b/i.test(lower)) {
    return {
      sipCode: sipCode ?? 486,
      category: 'busy',
      badgeLabel: `Line Busy${durationLabel}`,
      didRingGuess: 'likely_rang',
      verdict: 'The recipient was on another call or the line was busy.',
      recommendedAction: 'Safe to retry later during business hours.',
      severity: 'info',
    };
  }

  // 4. Voicemail / Answering Machine
  if (/voicemail|answering[_\s-]?machine/i.test(lower)) {
    return {
      sipCode,
      category: 'voicemail',
      badgeLabel: 'Went to Voicemail',
      didRingGuess: 'likely_rang',
      verdict: 'Call went to voicemail / answering machine without connecting to the author.',
      recommendedAction: 'Follow up with a brief email and retry in a different time window.',
      severity: 'info',
    };
  }

  // 5. SIP 480 / 408 / No Answer / Timeout
  if (
    sipCode === 480 ||
    sipCode === 408 ||
    sipCode === 487 ||
    /no[_\s-]?answer|unanswered|timeout|temporarily unavailable/i.test(lower)
  ) {
    return {
      sipCode: sipCode ?? 480,
      category: 'no_answer',
      badgeLabel: `No Answer — Rang Out${durationLabel}`,
      didRingGuess: 'likely_rang',
      verdict: 'Phone rang without being picked up or was temporarily unavailable.',
      recommendedAction: 'Safe to retry at another time of day and send a quick follow-up email.',
      severity: 'warning',
    };
  }

  // 6. SIP 5xx / Trunk / Network error
  if (
    (sipCode !== null && sipCode >= 500 && sipCode < 600) ||
    /service unavailable|bad gateway|server error|trunk|congestion/i.test(lower)
  ) {
    return {
      sipCode,
      category: 'trunk_or_network',
      badgeLabel: `Carrier / Network Temporary Error${sipCode ? ` (SIP ${sipCode})` : ''}`,
      didRingGuess: 'likely_no_ring',
      verdict: 'Temporary SIP trunk or carrier routing error prevented the call from connecting.',
      recommendedAction: 'Safe to retry after a short delay.',
      severity: 'info',
    };
  }

  return {
    sipCode,
    category: 'unknown',
    badgeLabel: sipCode ? `Call Failed (SIP ${sipCode})${durationLabel}` : `Call Failed${durationLabel}`,
    didRingGuess: 'unknown',
    verdict: input.errorReason || input.callSummary || 'Call could not be completed.',
    recommendedAction: 'Review the error details and follow up via email or retry manually.',
    severity: 'warning',
  };
}

