export interface ChatTurnLike {
  role?: string;
  content?: string;
  text?: string;
}

export interface AgentNoteLike {
  content: string;
  authorName?: string;
  createdAt?: Date | string;
}

export interface BuildLeadContextOptions {
  messages?: ChatTurnLike[];
  authorName?: string;
  objectiveNote?: string;
  existingContext?: string;
  fallbackTranscript?: string;
  maxLength?: number;
  advisorName?: string;
  replaceExistingNote?: boolean;
  agentNotes?: AgentNoteLike[];
}

const AGENT_NOTES_MARKER = '[CRITICAL HUMAN INSTRUCTIONS TO AGENT — FOLLOW STRICTLY]:';
const CONVERSATION_MARKER = '[Live Chat Conversation]:';
const OBJECTIVE_PREFIX = '[Call Objective / Notes]:';
const GENERIC_DEFAULT_NOTE = 'Captured during website live chat';

/**
 * Formats human-written agent instructions into a single high-priority prompt block
 * for ElevenLabs voice calls (inbound & outbound) and Live Chat agents.
 */
export function formatAgentNotesBlock(agentNotes?: AgentNoteLike[]): string {
  if (!Array.isArray(agentNotes) || agentNotes.length === 0) return '';
  const validNotes = agentNotes.filter((n) => n && typeof n.content === 'string' && n.content.trim());
  if (validNotes.length === 0) return '';

  const lines = validNotes.map((n) => {
    const author = (n.authorName || 'Consultant').trim();
    let timeStr = '';
    if (n.createdAt) {
      try {
        timeStr = new Date(n.createdAt).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        timeStr = '';
      }
    }
    const prefix = timeStr ? `(${timeStr}) ${author}` : author;
    return `- ${prefix}: ${n.content.trim()}`;
  });

  return `${AGENT_NOTES_MARKER}\n${lines.join('\n')}`;
}

/**
 * Extracts a clean human advisor first name from an ElevenLabs agent display name
 * (e.g. "Alex- chat-to-Call(LiveChat)" -> "Alex", "Emma - chat to Call" -> "Emma").
 */
export function deriveAdvisorNameFromAgentName(agentDisplayName?: string | null): string | null {
  const raw = (agentDisplayName || '').trim();
  if (!raw) return null;
  const match = raw.match(/^([A-Za-z]{2,20})(?=[\s\-_:(]|$)/);
  if (!match) return null;
  const token = match[1];
  if (/^(agent|voice|live|chat|outbound|inbound|default|unnamed|mph)$/i.test(token)) {
    return null;
  }
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

/**
 * Normalizes AI speaker labels in a saved chat transcript so a unified single-advisor
 * conversation never attributes its own prior chat turns to a different agent name.
 */
export function unifyTranscriptAdvisorName(transcript: string, advisorName?: string): string {
  const cleanText = (transcript || '').trim();
  const targetAdvisor = (advisorName || '').trim();
  if (!cleanText || !targetAdvisor) {
    return cleanText;
  }

  return cleanText
    .replace(/^(?:Emma|Alex|Jessica|Jassica|Advisor)(?=\s*:)/gim, targetAdvisor)
    .replace(/\bchat consultant (?:Emma|Alex|Jessica|Jassica)\b/gi, `chat consultant ${targetAdvisor}`);
}

/**
 * Formats an array of chat messages into a clean, chronological speaker-labeled transcript.
 */
export function formatChatMessagesTranscript(
  messages: ChatTurnLike[] = [],
  authorName?: string,
  advisorName?: string
): string {
  if (!Array.isArray(messages) || messages.length === 0) {
    return '';
  }

  const cleanAuthor = (authorName || '').trim();
  const userLabel =
    cleanAuthor && cleanAuthor.toLowerCase() !== 'author' && cleanAuthor.toLowerCase() !== 'there'
      ? `Author (${cleanAuthor})`
      : 'Author';

  const defaultAdvisor = advisorName?.trim() || 'Advisor';

  return messages
    .map((m) => {
      const text = (m.content || m.text || '').trim();
      if (!text) return '';

      let speaker = defaultAdvisor;
      if (m.role === 'user') {
        speaker = userLabel;
      } else if (m.role === 'admin') {
        speaker = 'Publishing Support';
      }
      return `${speaker}: ${text}`;
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Splits an existing Lead.context string into its header note and preserved conversation transcript (if any).
 */
export function parseExistingLeadContext(existingContext?: string): {
  existingNote: string;
  existingTranscript: string;
} {
  let raw = (existingContext || '').trim();
  if (!raw) {
    return { existingNote: '', existingTranscript: '' };
  }

  // Strip any previously prepended human-to-agent instruction banner before parsing objective notes
  if (raw.startsWith(AGENT_NOTES_MARKER)) {
    const nextSectionIdx = raw.indexOf(OBJECTIVE_PREFIX);
    if (nextSectionIdx !== -1) {
      raw = raw.slice(nextSectionIdx).trim();
    } else {
      const convIdx = raw.indexOf(CONVERSATION_MARKER);
      raw = convIdx !== -1 ? raw.slice(convIdx).trim() : '';
    }
  }
  if (!raw) {
    return { existingNote: '', existingTranscript: '' };
  }

  const markerIdx = raw.indexOf(CONVERSATION_MARKER);
  if (markerIdx === -1) {
    const cleanedNote = raw.startsWith(OBJECTIVE_PREFIX)
      ? raw.slice(OBJECTIVE_PREFIX.length).trim()
      : raw;
    return { existingNote: cleanedNote, existingTranscript: '' };
  }

  const beforeMarker = raw.slice(0, markerIdx).trim();
  const afterMarker = raw.slice(markerIdx + CONVERSATION_MARKER.length).trim();

  const cleanedNote = beforeMarker.startsWith(OBJECTIVE_PREFIX)
    ? beforeMarker.slice(OBJECTIVE_PREFIX.length).trim()
    : beforeMarker;

  return {
    existingNote: cleanedNote,
    existingTranscript: afterMarker,
  };
}

/**
 * Builds a structured Lead.context string containing both:
 * 1) [Call Objective / Notes] (for quick CRM summary & call objective)
 * 2) [Live Chat Conversation] (the entire chronological chat history for voice calls & CRM review)
 */
export function buildLeadConversationContext({
  messages,
  authorName,
  objectiveNote,
  existingContext,
  fallbackTranscript,
  maxLength = 25000,
  advisorName,
  replaceExistingNote = false,
  agentNotes,
}: BuildLeadContextOptions): string {
  const { existingNote, existingTranscript } = parseExistingLeadContext(existingContext);
  const agentNotesPrefix = formatAgentNotesBlock(agentNotes);

  // Merge objective notes cleanly without duplicating identical phrases (or replace when starting a fresh session/persona)
  const incomingNote = parseExistingLeadContext(objectiveNote).existingNote;
  const noteParts: string[] = [];

  if (!replaceExistingNote && existingNote && existingNote !== GENERIC_DEFAULT_NOTE) {
    noteParts.push(unifyTranscriptAdvisorName(existingNote, advisorName));
  }
  if (incomingNote && incomingNote !== GENERIC_DEFAULT_NOTE) {
    const normalizedIncoming = unifyTranscriptAdvisorName(incomingNote, advisorName);
    const alreadyIncluded = noteParts.some((part) =>
      part.toLowerCase().includes(normalizedIncoming.toLowerCase())
    );
    if (!alreadyIncluded) {
      noteParts.push(normalizedIncoming);
    }
  }

  const finalNote =
    noteParts.length > 0
      ? noteParts.join(' | ')
      : unifyTranscriptAdvisorName(
          incomingNote || (!replaceExistingNote ? existingNote : '') || GENERIC_DEFAULT_NOTE,
          advisorName
        );

  // Build transcript from latest messages, or fallbackTranscript, or keep existingTranscript
  const freshTranscript = formatChatMessagesTranscript(messages || [], authorName, advisorName);
  const effectiveTranscript = unifyTranscriptAdvisorName(
    (freshTranscript || fallbackTranscript || (!replaceExistingNote ? existingTranscript : '') || '').trim(),
    advisorName
  );

  const notesBanner = agentNotesPrefix ? `${agentNotesPrefix}\n\n` : '';

  if (!effectiveTranscript) {
    return `${notesBanner}${OBJECTIVE_PREFIX} ${finalNote}`;
  }

  const headerBlock = `${notesBanner}${OBJECTIVE_PREFIX} ${finalNote}\n\n${CONVERSATION_MARKER}\n`;
  const fullCombined = `${headerBlock}${effectiveTranscript}`;

  if (fullCombined.length <= maxLength) {
    return fullCombined;
  }

  // Only if an extraordinarily long session exceeds 25k chars, keep header + most recent tail
  const availableForTranscript = Math.max(2000, maxLength - headerBlock.length - 40);
  const tailTranscript = effectiveTranscript.slice(-availableForTranscript);
  return `${headerBlock}...[earlier turns omitted]...\n${tailTranscript}`;
}

