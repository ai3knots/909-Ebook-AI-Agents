/**
 * Utility for resolving and formatting real author names and profiles
 * across CRM chat tables, details pages, and lead views.
 */

const PLACEHOLDER_NAMES = new Set([
  'author',
  'test',
  'anonymous',
  'anonymous visitor',
  'visitor',
  'web visitor',
  'user',
  'client',
  'customer',
  'lead',
  'facebook author',
  'instagram author',
  'web author',
  'social author',
  'social user',
  'instagram user',
  'facebook user',
  'messenger author',
  'unknown',
  'null',
  'undefined',
  'pending',
]);

/**
 * Checks if a name is a generic placeholder rather than a real person's name.
 */
export function isPlaceholderName(name: string | null | undefined): boolean {
  if (!name) return true;
  const clean = name.trim().toLowerCase();
  if (!clean || clean.length < 2) return true;
  if (PLACEHOLDER_NAMES.has(clean)) return true;
  if (/^user\s+\d+$/i.test(clean)) return true;
  if (/^author\s+\d+$/i.test(clean)) return true;
  if (/^test\s+\d*$/i.test(clean)) return true;
  if (/^lead\s+\d*$/i.test(clean)) return true;
  return false;
}

const NAME_STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'so', 'as', 'at', 'by', 'for', 'from', 'in', 'into',
  'of', 'off', 'on', 'onto', 'out', 'over', 'to', 'up', 'with', 'about', 'against', 'between',
  'through', 'during', 'before', 'after', 'above', 'below', 'under', 'again', 'further', 'then',
  'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few',
  'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'than',
  'too', 'very', 'can', 'will', 'just', 'should', 'now', 'writing', 'looking', 'interested',
  'trying', 'working', 'hoping', 'ready', 'please', 'pleased', 'right', 'good', 'great', 'sure',
  'asking', 'wondering', 'seeking', 'submitting', 'author', 'writer', 'book', 'publishing', 'publish',
  'new', 'old', 'happy', 'glad', 'fine', 'okay', 'ok', 'yes', 'no', 'yep', 'yeah', 'nah',
  'hello', 'hi', 'hey', 'dear', 'we', 'they', 'he', 'she', 'it', 'us', 'them', 'him', 'her',
  'my', 'your', 'his', 'their', 'our', 'first', 'published', 'first-time', 'later', 'privacy',
  'assistant', 'consultant', 'advisor', 'marketing', 'company', 'agent', 'alex', 'emma', 'thanks',
  'thank', 'please', 'sorry', 'actually', 'really', 'currently', 'already', 'something', 'nothing',
]);

/**
 * Checks if a candidate string looks like a legitimate human person's name.
 */
export function isValidPersonName(candidate: string | null | undefined): boolean {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (trimmed.length < 2 || trimmed.length > 50) return false;
  if (isPlaceholderName(trimmed)) return false;

  const words = trimmed.split(/\s+/);
  if (words.length < 1 || words.length > 4) return false;

  for (const word of words) {
    const lower = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!lower || NAME_STOP_WORDS.has(lower)) return false;
    // Each word in a proper name should start with an uppercase letter
    if (!/^[A-Z][a-zA-Z'\-]*$/.test(word)) return false;
  }

  return true;
}

/**
 * Attempts to extract the author's real full name from message transcripts
 * when the author introduces themselves (e.g. "My name is Kashif Ali", "I'm Kashif Ali").
 */
export function extractAuthorNameFromMessages(messages: any[]): string | null {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const normalizeWordsToTitleCase = (raw: string): string | null => {
    const cleaned = raw
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ')
      .replace(/^(?:hi|hello|hey|yes|yeah|yep|sure)[,!.\s]+/i, '')
      .replace(/^(?:my\s+name\s+is|i'?m|i\s+am|it'?s|its|this\s+is|call\s+me|name\s*(?:is|'s|:))\s+/i, '')
      .replace(/[.!?,;:"']+$/g, '')
      .trim();

    if (!cleaned || cleaned.length < 2 || cleaned.length > 45) return null;
    if (/\d/.test(cleaned)) return null;
    if (
      /\b(not now|not yet|later|prefer not|rather not|no thanks|don'?t want|can'?t|cannot|won'?t|privacy|more info)\b/i.test(
        cleaned
      )
    ) {
      return null;
    }

    const parts = cleaned.split(/\s+/);
    if (parts.length < 1 || parts.length > 3) return null;

    const titled: string[] = [];
    for (const part of parts) {
      const alpha = part.replace(/[^a-zA-Z'-]/g, '');
      if (!alpha || alpha.length < 2) return null;
      if (NAME_STOP_WORDS.has(alpha.toLowerCase())) return null;
      if (!/^[a-zA-Z][a-zA-Z'-]*$/.test(alpha)) return null;
      titled.push(alpha.charAt(0).toUpperCase() + alpha.slice(1));
    }

    const candidate = titled.join(' ');
    return isPlaceholderName(candidate) ? null : candidate;
  };

  let contextualName: string | null = null;
  let aiConfirmedName: string | null = null;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg) continue;
    const rawContent = msg.content || msg.text || '';
    if (typeof rawContent !== 'string') continue;
    const text = rawContent.trim();
    if (!text) continue;

    if (msg.role === 'user') {
      const cleanUserText = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ');

      // 1. Explicit self-introduction ("My name is Kashif Ali", "Call me Sarah", "Name: David Miller")
      const explicitMatch = cleanUserText.match(
        /\b(?:my\s+name\s+is|name\s+is|name's|call\s+me|name\s*:\s*)\s*([a-zA-Z][a-zA-Z'-]{1,20}(?:\s+[a-zA-Z][a-zA-Z'-]{1,20}){0,2})(?=\s*(?:[,.;!?\n]|and\b|but\b|i\b|my\b|$))/i
      );
      if (explicitMatch?.[1]) {
        const candidate = normalizeWordsToTitleCase(explicitMatch[1]);
        if (candidate) return candidate;
      }

      // 2. "I am [Name]" / "I'm [Name]" / "This is [Name]"
      const iamMatch = cleanUserText.match(
        /(?:^|\b)(?:i\s+am|i'm|this\s+is)\s+([A-Z][a-zA-Z'\-]+(?:\s+[A-Z][a-zA-Z'\-]+){0,2})(?:\s*[,.;!?\n]|$)/
      );
      if (iamMatch?.[1]) {
        const candidate = normalizeWordsToTitleCase(iamMatch[1]);
        if (candidate) return candidate;
      }

      // 3. Contextual reply to a preceding agent message asking for the visitor's name
      if (!contextualName) {
        for (let j = i - 1; j >= 0; j--) {
          const prev = messages[j];
          if (!prev) continue;
          if (prev.role === 'user') break;
          if (prev.role === 'agent' || prev.role === 'admin') {
            const prevText = String(prev.content || prev.text || '');
            if (
              /(?:your\s+name|may\s+i\s+(?:have|know)\s+your\s+name|who\s+(?:am\s+i|i'?m)\s+(?:speaking|chatting)\s+with|could\s+you\s+(?:share|provide)\s+your\s+name|your\s+good\s+name)/i.test(
                prevText
              )
            ) {
              const candidate = normalizeWordsToTitleCase(text);
              if (candidate) {
                contextualName = candidate;
              }
            }
            break;
          }
        }
      }
    } else if (msg.role === 'agent' && !aiConfirmedName) {
      // 4. Fallback: AI confirmation greeting ("Nice to meet you, Katelyn!", "Great to meet you, Kashif Ali.")
      const aiMatch = text.match(
        /\b(?:nice\s+to\s+meet\s+you|pleasure\s+to\s+meet\s+you|great\s+to\s+meet\s+you|welcome\s+aboard),\s+([A-Z][a-zA-Z'-]{1,20}(?:\s+[A-Z][a-zA-Z'-]{1,20}){0,2})(?=[!.,\s])/
      );
      if (aiMatch?.[1]) {
        const candidate = aiMatch[1].trim();
        if (isValidPersonName(candidate)) {
          aiConfirmedName = candidate;
        }
      }
    }
  }

  return contextualName || aiConfirmedName;
}

export interface ChatAuthorInfo {
  displayName: string;
  firstName: string;
  lastName: string;
  profilePic: string | null;
  username: string | null;
  isRealName: boolean;
  source: 'analysis' | 'visitor' | 'lead' | 'transcript' | 'username' | 'fallback';
}

/**
 * Resolves the actual person's name (e.g. "Kashif Ali") from all available data sources
 * with strict filtering to prevent placeholder names ("Author", "Test", "User 76084") from showing.
 */
export function getChatAuthorDetails(chat: any): ChatAuthorInfo {
  if (!chat) {
    return {
      displayName: 'Anonymous Visitor',
      firstName: 'Anonymous',
      lastName: '',
      profilePic: null,
      username: null,
      isRealName: false,
      source: 'fallback',
    };
  }

  const profilePic =
    chat.leadId?.profilePic ||
    chat.rawWebhookPayload?.visitor?.profilePic ||
    chat.rawWebhookPayload?.profilePic ||
    null;

  const username =
    chat.leadId?.socialUsername ||
    chat.rawWebhookPayload?.visitor?.username ||
    chat.rawWebhookPayload?.username ||
    null;

  // 1. Check Gemini AI analysis authorName
  const analysisName = chat.rawWebhookPayload?.analysis?.authorName?.trim();
  if (analysisName && !isPlaceholderName(analysisName)) {
    const parts = analysisName.split(/\s+/);
    return {
      displayName: analysisName,
      firstName: parts[0] || analysisName,
      lastName: parts.slice(1).join(' '),
      profilePic,
      username,
      isRealName: true,
      source: 'analysis',
    };
  }

  // 2. Check Visitor payload (from Meta Profile or live chat widget)
  const visitorFullName = (
    chat.rawWebhookPayload?.visitor?.name ||
    chat.rawWebhookPayload?.visitor?.fullName ||
    chat.rawWebhookPayload?.name ||
    ''
  ).trim();
  if (visitorFullName && !isPlaceholderName(visitorFullName)) {
    const parts = visitorFullName.split(/\s+/);
    return {
      displayName: visitorFullName,
      firstName: chat.rawWebhookPayload?.visitor?.firstName || parts[0] || visitorFullName,
      lastName: chat.rawWebhookPayload?.visitor?.lastName || parts.slice(1).join(' '),
      profilePic,
      username,
      isRealName: true,
      source: 'visitor',
    };
  }

  // 3. Check linked Lead
  if (chat.leadId) {
    const leadFull = `${chat.leadId.firstName || ''} ${chat.leadId.lastName || ''}`.trim();
    if (leadFull && !isPlaceholderName(leadFull)) {
      return {
        displayName: leadFull,
        firstName: chat.leadId.firstName || leadFull,
        lastName: chat.leadId.lastName || '',
        profilePic,
        username,
        isRealName: true,
        source: 'lead',
      };
    }
  }

  // 4. Check message transcript for self-introduction
  const transcriptName = extractAuthorNameFromMessages(chat.messages);
  if (transcriptName && !isPlaceholderName(transcriptName)) {
    const parts = transcriptName.split(/\s+/);
    return {
      displayName: transcriptName,
      firstName: parts[0] || transcriptName,
      lastName: parts.slice(1).join(' '),
      profilePic,
      username,
      isRealName: true,
      source: 'transcript',
    };
  }

  // 5. Social Username fallback (e.g. "@kashif_ali")
  if (username) {
    const cleanUser = username.startsWith('@') ? username : `@${username}`;
    return {
      displayName: cleanUser,
      firstName: username.replace(/^@/, ''),
      lastName: '',
      profilePic,
      username,
      isRealName: true,
      source: 'username',
    };
  }

  // 6. Final fallback: User ID or Anonymous Visitor
  const fallbackId = chat.senderPsid ? `User ${chat.senderPsid.slice(-5)}` : 'Anonymous Visitor';
  return {
    displayName: fallbackId,
    firstName: fallbackId,
    lastName: '',
    profilePic,
    username: null,
    isRealName: false,
    source: 'fallback',
  };
}
