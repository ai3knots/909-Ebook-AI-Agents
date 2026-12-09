import LeadModel from '@/models/Lead';
import { getNewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import {
  LIVE_CHAT_ADVISOR,
  LiveChatAdvisorPersona,
  resolveLiveChatAdvisorName,
} from '@/lib/liveChatAdvisorConfig';

/**
 * Returns true only when the visitor explicitly refused sharing a phone number or asked for email-only communication.
 */
export function hasExplicitPhoneRefusalInChat(userText: string): boolean {
  return (
    /\b(no|not|won'?t|don'?t|do not|can'?t|cannot|refuse|never|not comfortable|not comfertale|prefer not|rather not)\b[\s\S]{0,45}\b(phone|number|call|calling)\b/i.test(
      userText
    ) ||
    /\b(just email|only email|email only|keep (?:it |things )?(?:in writing|on email|by email))\b/i.test(userText)
  );
}

/**
 * Concatenates historical visitor turns from a ChatLog document with the current turn text.
 */
export function getCombinedUserHistory(chatDoc: any, latestUserMessage = ''): string {
  const pastUserText = (chatDoc?.messages || [])
    .filter((m: any) => m.role === 'user')
    .map((m: any) => m.content || '')
    .join('\n');
  return `${pastUserText}\n${latestUserMessage}`;
}

/**
 * Resolves the active session's advisor persona and display name from ChatLog metadata or runtime config.
 */
export async function resolveSessionAdvisorInfo(chatDoc: any): Promise<{
  advisorPersona: LiveChatAdvisorPersona;
  advisorName: string;
  sessionMeta: Record<string, any>;
  runtimeConfig: any;
}> {
  const runtimeConfig = await getNewLiveChatRuntimeConfig().catch(() => null);
  const sessionMeta = chatDoc?.rawWebhookPayload?.metadata || {};
  const advisorPersona: LiveChatAdvisorPersona = LIVE_CHAT_ADVISOR.persona;
  const advisorName = resolveLiveChatAdvisorName(
    sessionMeta.advisorName || runtimeConfig?.advisorName
  );

  return { advisorPersona, advisorName, sessionMeta, runtimeConfig };
}

/**
 * Resolves a visitor's phone number from tool input, ChatLog visitor payload, or linked Lead document.
 */
export async function resolvePhoneFromChatOrLead(
  explicitPhone: string | undefined,
  chatDoc: any
): Promise<string> {
  let resolved = (explicitPhone || '').trim();
  if (!resolved && chatDoc?.rawWebhookPayload?.visitor?.phone) {
    resolved = String(chatDoc.rawWebhookPayload.visitor.phone).trim();
  }
  if (!resolved && chatDoc?.leadId) {
    const linkedLead = await LeadModel.findById(chatDoc.leadId).lean();
    if (linkedLead?.phoneNumber) {
      resolved = String(linkedLead.phoneNumber).trim();
    }
  }
  return resolved;
}

