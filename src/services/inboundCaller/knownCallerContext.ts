import {
  buildLeadConversationContext,
  formatAgentNotesBlock,
  formatChatMessagesTranscript,
  parseExistingLeadContext,
  unifyTranscriptAdvisorName,
} from '@/lib/leadContextBuilder';
import { formatUnifiedLeadAwarenessBlock } from '@/lib/unifiedLeadContext';
import { receptionGreeting } from './newCallerResponse';

const PLACEHOLDER_NAMES = ['author', 'inbound caller', 'unknown', 'visitor', 'there'];
const UNKNOWN_TOPIC = /^(unknown|not specified|book project)$/i;
const UNKNOWN_STAGE = /^(unknown|not specified)$/i;

/** "there" / "Author" when the stored first name is a placeholder rather than a real name. */
export function resolveCallerNames(lead: any) {
  const first = String(lead.firstName || '').trim();
  const isPlaceholder = !first || PLACEHOLDER_NAMES.includes(first.toLowerCase());
  return {
    friendlyName: isPlaceholder ? 'there' : first,
    fullName: isPlaceholder ? 'Author' : `${lead.firstName || ''} ${lead.lastName || ''}`.trim(),
  };
}

function knownValue(value: unknown, unknown: RegExp): string {
  const text = String(value || '').trim();
  return text && !unknown.test(text) ? text : '';
}

export function resolveTopicAndStage(lead: any, aggregated: any) {
  const topic =
    knownValue(lead.bookTopic, UNKNOWN_TOPIC) ||
    knownValue(aggregated?.context?.book_topic, UNKNOWN_TOPIC) ||
    'your book project';
  const stage =
    knownValue(lead.writingStage, UNKNOWN_STAGE) || aggregated?.context?.writing_stage || 'Not yet shared';
  return { topic, stage };
}

export function summarizeRecentCalls(callLogs: any[]): string {
  if (!callLogs.length) return 'No past calls found.';
  return callLogs
    .map((log, i) => {
      const date = new Date(log.createdAt).toLocaleDateString();
      const outcome = log.callOutcome || log.callStatus;
      return `Call ${i + 1} (${date}, stage: ${log.lastCompletedStage || 'unknown'}, outcome: ${outcome}): ${log.callSummary || 'No summary available.'}`;
    })
    .join(' | ');
}

export function resolveTranscript(lead: any, linkedChat: any, aggregated: any, fullName: string, advisor: string) {
  const { existingTranscript } = parseExistingLeadContext(lead.context);
  const raw =
    aggregated?.context?.full_chat_transcript ||
    formatChatMessagesTranscript(linkedChat?.messages || [], fullName, advisor) ||
    existingTranscript ||
    '';
  return unifyTranscriptAdvisorName(raw, advisor);
}

/** Chat + calls + human notes merged into the single `context` block the agent reads. */
export function buildCallerContext(p: {
  lead: any;
  linkedChat: any;
  callLogs: any[];
  fullName: string;
  advisor: string;
  topic: string;
  stage: string;
  transcript: string;
}) {
  const { lead, linkedChat, callLogs } = p;
  const objectiveNote = [
    `Author ${p.fullName} inquiring regarding ${p.topic} (stage: ${p.stage}).`,
    lead.callSummary || lead.lastCallSummary || '',
  ]
    .filter(Boolean)
    .join(' | ');
  const base = buildLeadConversationContext({
    messages: linkedChat?.messages || [],
    authorName: p.fullName,
    advisorName: p.advisor,
    objectiveNote,
    existingContext: lead.context,
    fallbackTranscript: p.transcript,
    replaceExistingNote: Boolean(linkedChat?.messages?.length),
    agentNotes: lead.agentNotes,
  });
  const awareness = formatUnifiedLeadAwarenessBlock({ lead, chats: linkedChat ? [linkedChat] : [], callLogs });
  return {
    fullContext: awareness ? `${base}\n${awareness}` : base,
    awareness,
    agentNotes: formatAgentNotesBlock(lead.agentNotes),
  };
}

/** Inbound greeting for a returning author. It never claims that we dialled them. */
export function buildReturningGreeting(friendlyName: string, topic: string, advisor: string): string {
  if (friendlyName === 'there') return receptionGreeting(advisor);
  const welcome = `Hi ${friendlyName}, welcome back to Marketing and Publishing House, this is ${advisor}.`;
  return topic !== 'your book project'
    ? `${welcome} Good to hear from you about ${topic}—how can I help you today?`
    : `${welcome} How can I help you with your book project today?`;
}
