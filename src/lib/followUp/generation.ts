import { getChatAuthorDetails } from '@/lib/authorName';
import type { SeenStatus } from '@/lib/followUp/eligibility';
import { pickGreetingName } from '@/lib/followUp/name';
import { FollowUpPromptInput, pickOpenerHint } from '@/lib/followUp/prompt';
import type { CandidateChat, CandidateLead } from '@/lib/followUp/sweep';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Everything the model needs to write a draft for one chat. Shared by the hourly sweep and the
 * "Regenerate" button so both produce drafts the same way.
 */
export function buildDraftInput(params: {
  chat: CandidateChat;
  lead: CandidateLead | null;
  step: 1 | 2;
  previousFollowUpText?: string | null;
  declineSignal?: string | null;
  seenStatus?: SeenStatus | null;
  now: Date;
}): Omit<FollowUpPromptInput, 'retryFeedback'> {
  const { chat, lead, step, now } = params;
  const messages = chat.messages || [];

  const author = getChatAuthorDetails(chat);
  const realName = author.isRealName && author.source !== 'username' && author.source !== 'fallback';

  const lastTs = messages[messages.length - 1]?.timestamp;
  const lastMs = lastTs ? new Date(lastTs).getTime() : NaN;

  return {
    step,
    platform: chat.platform,
    authorFirstName: realName ? pickGreetingName(author.displayName) : null,
    bookTopic: lead?.bookTopic || null,
    writingStage: lead?.writingStage || null,
    conversationStage: chat.conversationStage || null,
    chatSummary: chat.chatSummary || chat.rawWebhookPayload?.analysis?.summary || null,
    messages,
    previousFollowUpText: step === 2 ? params.previousFollowUpText || null : null,
    declineSignal: params.declineSignal || null,
    openerHint: pickOpenerHint(String(chat.senderPsid || chat._id)),
    hoursSinceLastMessage: Number.isNaN(lastMs) ? null : Math.max(0, (now.getTime() - lastMs) / HOUR_MS),
    seenStatus: params.seenStatus ?? null,
  };
}
