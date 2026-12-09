import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { SystemMessage } from '@langchain/core/messages';
import { z } from 'zod';

export interface ConsentCheckTurn {
  role: 'user' | 'agent' | string;
  content: string;
}

export type CallConsentDecision =
  | 'CALL_NOW_CONSENTED'
  | 'NOT_CONSENTED'
  | 'SCHEDULE_LATER'
  | 'DECLINED_OR_CHAT_ONLY';

export interface CallConsentVerificationResult {
  consented: boolean;
  decision: CallConsentDecision;
  reason: string;
}

const callConsentSchema = z.object({
  decision: z
    .enum([
      'CALL_NOW_CONSENTED',
      'NOT_CONSENTED',
      'SCHEDULE_LATER',
      'DECLINED_OR_CHAT_ONLY',
    ])
    .describe(
      'Whether the visitor explicitly gave unambiguous consent to receive an immediate outbound phone call right now.'
    ),
  reason: z
    .string()
    .describe('Brief 1-sentence justification referencing what the visitor asked or confirmed.'),
});

const CONSENT_VERIFIER_SYSTEM_PROMPT = `You are a strict telephony consent auditor for a live publishing chat.
Your job is to decide whether the HUMAN visitor has explicitly consented to receive an IMMEDIATE phone call RIGHT NOW.

Read the chronological conversation carefully and return ONLY the structured decision:

1. CALL_NOW_CONSENTED:
   - Return ONLY when the visitor clearly and unambiguously wants to talk by phone RIGHT NOW, OR clearly says "yes" / confirms directly in response to an offer to call them right now.
   - Examples that ARE consent:
     * Agent asks "Would you like me to give you a quick call right now?" -> User says "yes" / "sure" / "ok call me".
     * User clicked/typed "Speak Over the Phone Now" or says "I want a telephone conversation now, here is my number 901-485-0591".
     * User says "please call me right now at 901-485-0591".

2. NOT_CONSENTED:
   - Merely pasting or sharing a phone number (e.g. "901-485-0591" or "here is my number for your file") WITHOUT a clear request or confirmation to be called right now is NEVER consent!
   - Even if an inactivity check like "Are we connected?" appeared right before they pasted their number, pasting a bare number does NOT mean "call me now".
   - Answering an agent's contact-capture prompt ("What is your phone number and email?") is NOT consent to dial immediately unless the agent explicitly asked to call right now and the visitor agreed to an immediate call, or the visitor explicitly asked to be called right now.
   - If the visitor asked an unrelated question ("are you bot?") after/around a vague prompt ("Would you like me to connect you with a consultant?") and then later just pasted a phone number, that is NOT consent.

3. SCHEDULE_LATER:
   - The visitor wants a callback at a later time/date (e.g., "call me after lunch", "tomorrow at 3pm", "schedule a call", "not right now, call me tonight").

4. DECLINED_OR_CHAT_ONLY:
   - The visitor declined a call, wants to stay in chat/email only, or revoked earlier call interest (e.g., "actually just message me here", "don't call me", "no thanks", "just chat").

CRITICAL SAFETY RULE: When in doubt, choose NOT_CONSENTED. False positives (dialing unconsented users) are unacceptable.`;

const CONSENT_VERIFIER_TIMEOUT_MS = 3500;

/**
 * Pure LLM verifier (fail-closed) that inspects recent conversation turns and determines
 * whether the visitor explicitly consented to an immediate outbound phone call right now.
 */
export async function verifyImmediateCallConsentWithLLM(
  turns: ConsentCheckTurn[],
  modelName = 'gemini-3.5-flash-lite'
): Promise<CallConsentVerificationResult> {
  const cleaned = turns
    .map((t) => ({
      role: t.role === 'user' || t.role === 'human' ? 'VISITOR' : 'AGENT',
      content: (t.content || '').trim(),
    }))
    .filter((t) => t.content.length > 0)
    .slice(-14);

  if (cleaned.length === 0) {
    return {
      consented: false,
      decision: 'NOT_CONSENTED',
      reason: 'No conversation turns available.',
    };
  }

  const currentKey = getGeminiApiKey();

  if (!currentKey) {
    return {
      consented: false,
      decision: 'NOT_CONSENTED',
      reason: 'No Gemini API key configured (fail-closed).',
    };
  }

  const transcript = cleaned
    .map((t, idx) => `${idx + 1}. ${t.role}: ${t.content}`)
    .join('\n');

  try {
    const model = createGeminiModel({
      apiKey: currentKey,
      model: modelName,
      temperature: 0,
      maxRetries: 0,
    }).withStructuredOutput(callConsentSchema);

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`Consent verifier timed out after ${CONSENT_VERIFIER_TIMEOUT_MS}ms`));
      }, CONSENT_VERIFIER_TIMEOUT_MS);
    });

    try {
      const result = await Promise.race([
        model.invoke([
          new SystemMessage(CONSENT_VERIFIER_SYSTEM_PROMPT),
          {
            role: 'user',
            content: `Evaluate this live-chat transcript and return the consent decision:\n\n${transcript}`,
          },
        ]),
        timeoutPromise,
      ]);

      const decision: CallConsentDecision = result?.decision || 'NOT_CONSENTED';
      return {
        consented: decision === 'CALL_NOW_CONSENTED',
        decision,
        reason: result?.reason || '',
      };
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  } catch (error) {
    console.warn('⚠️ [New Live Chat Consent] LLM verifier failed (fail-closed):', error);
    return {
      consented: false,
      decision: 'NOT_CONSENTED',
      reason: 'Consent verifier error/timeout (fail-closed).',
    };
  }
}
