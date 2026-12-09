import { getAuthorName } from '@/lib/shared';

const SIGN_OFF_LINE_RE =
  /^(?:best\s+regards|warm\s+regards|kind\s+regards|regards|sincerely|warmly|best|talk\s+soon|respectfully)[,!\.\s]*$/i;

const TRAILING_SIGNATURE_LINE_RE =
  /^(?:[-•*]?\s*(?:direct\s*)?(?:phone|email|tel|call|website|web)\s*:|senior\s+publishing\s+consultant\b|publishing\s+consultant\b|author\s+relations\b|marketing\s*(?:&|and)\s*publishing\s+house\b|(?:alex|emma)(?:\s*\|\s*.*)?$|https?:\/\/(?:www\.)?marketingandpublishinghousellc\.com|(?:www\.)?marketingandpublishinghousellc\.com|please\s+save\s+my\s+direct\s+contact\s+information\b)/i;

const DEPARTURE_SIGNALS = [
  'tomorrow',
  'have to leave',
  'got to go',
  'wife is waiting',
  'husband is waiting',
  'pick this up',
  'contact me there',
  'email details',
  'send details',
  'send over details',
  'email me',
  'closing the phone',
  'talk to you am',
  'event',
];

/**
 * Extracts author email from chat log metadata, webhook payload, linked lead, or chat messages.
 */
export function extractAuthorEmail(chat: any, lead?: any): string | null {
  if (chat?.followUpEmailDraft?.recipientEmail) {
    return chat.followUpEmailDraft.recipientEmail;
  }
  if (lead?.email && lead.email.includes('@')) {
    return lead.email.trim();
  }
  if (
    chat?.rawWebhookPayload?.visitor?.email &&
    chat.rawWebhookPayload.visitor.email.includes('@')
  ) {
    return chat.rawWebhookPayload.visitor.email.trim();
  }

  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
  if (Array.isArray(chat?.messages)) {
    for (const msg of chat.messages) {
      if (msg.role === 'user' && typeof msg.content === 'string') {
        const match = msg.content.match(emailRegex);
        if (match && match[0]) {
          return match[0].replace(/,+$/, '').trim();
        }
      }
    }
  }

  return null;
}

/**
 * Extracts author name from lead, metadata, or transcript.
 */
export function extractAuthorName(chat: any, lead?: any): string {
  if (lead?.firstName) {
    return getAuthorName(lead, '');
  }
  if (chat?.rawWebhookPayload?.visitor?.name && chat.rawWebhookPayload.visitor.name !== 'Visitor') {
    return chat.rawWebhookPayload.visitor.name.trim();
  }

  if (Array.isArray(chat?.messages)) {
    for (const msg of chat.messages) {
      if (msg.role === 'user' && typeof msg.content === 'string') {
        const nameMatch = msg.content.match(
          /(?:my name is|i am|this is|call me)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i
        );
        if (nameMatch && nameMatch[1]) {
          return nameMatch[1].trim();
        }
      }
    }
  }

  return 'Author';
}

/**
 * Formats conversation message turns into clean readable text for Gemini.
 */
export function formatTranscript(messages: any[], advisorName = 'Alex'): string {
  return (messages || [])
    .map((m: any) => {
      const roleLabel =
        m.role === 'user'
          ? 'Author'
          : m.role === 'admin'
            ? 'CRM Admin'
            : `${advisorName} (MPH Advisor)`;
      return `${roleLabel}: ${m.content}`;
    })
    .join('\n');
}

/**
 * Formats ElevenLabs voice call transcript turns into readable dialogue for context-aware email drafting.
 */
export function formatVoiceCallTranscript(
  callLog?: any,
  authorName?: string,
  advisorName = 'Alex'
): string {
  const rawTurns = callLog?.rawWebhookPayload?.transcript;
  if (!Array.isArray(rawTurns) || rawTurns.length === 0) {
    return 'No recorded voice call transcript turns.';
  }

  const authorLabel =
    authorName && authorName.toLowerCase() !== 'author' ? `Author (${authorName})` : 'Author';

  const lines = rawTurns
    .slice(-30)
    .map((t: any) => {
      const text = String(t?.message || t?.text || '').trim();
      if (!text) return '';
      const roleLower = String(t?.role || '').toLowerCase();
      const speaker =
        roleLower === 'agent' || roleLower === 'assistant'
          ? `${advisorName} (Voice)`
          : authorLabel;
      return `${speaker}: ${text}`;
    })
    .filter(Boolean);

  if (lines.length === 0) {
    return 'No recorded voice call transcript turns.';
  }

  const joined = lines.join('\n');
  return joined.length > 6000
    ? `...[earlier call turns omitted]...\n${joined.slice(-5900)}`
    : joined;
}

/**
 * Removes any trailing sign-off or contact signature block so the email template
 * can inject active DB/env contact variables cleanly via template placeholders.
 */
export function stripTrailingEmailSignature(
  rawBody: string,
  _activeEmail?: string,
  _activePhone?: string
): string {
  if (!rawBody) return '';
  let lines = rawBody.replace(/\r\n/g, '\n').split('\n');

  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }

  const searchStart = Math.max(1, lines.length - 14);
  for (let i = searchStart; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (SIGN_OFF_LINE_RE.test(trimmed)) {
      const remaining = lines
        .slice(i + 1)
        .map((l) => l.trim())
        .filter(Boolean);
      const looksLikeSignatureBlock =
        remaining.length <= 8 && remaining.every((l) => l.length <= 110);
      if (looksLikeSignatureBlock) {
        lines = lines.slice(0, i);
        break;
      }
    }
  }

  while (lines.length > 0) {
    const last = lines[lines.length - 1].trim();
    if (!last || TRAILING_SIGNATURE_LINE_RE.test(last)) {
      lines.pop();
      continue;
    }
    break;
  }

  return lines.join('\n').trim();
}

/**
 * Checks if author indicated exit/departure or deferred contact.
 */
export function detectIfFollowUpEmailRecommended(
  chat: any
): { recommended: boolean; reason?: string } {
  const email = extractAuthorEmail(chat);
  if (!email) return { recommended: false, reason: 'No email address found' };

  if (chat.followUpEmailDraft?.status === 'sent') {
    return { recommended: false, reason: 'Follow-up email already sent' };
  }

  const transcript = (chat.messages || [])
    .map((m: any) => m.content || '')
    .join(' ')
    .toLowerCase();

  if (DEPARTURE_SIGNALS.some((sig) => transcript.includes(sig))) {
    return {
      recommended: true,
      reason: 'Author provided email and deferred contact to tomorrow/email.',
    };
  }

  return { recommended: true, reason: 'Author provided email on website chat.' };
}
