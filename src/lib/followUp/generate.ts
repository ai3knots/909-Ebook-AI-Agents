import { z } from 'zod';
import { createGeminiModel, getGeminiApiKey } from '@/lib/ai/gemini';
import { HumanMessage } from '@langchain/core/messages';
import { buildFollowUpPrompt, FollowUpPromptInput } from '@/lib/followUp/prompt';
import { finalizeGeneration, RawGeneration } from '@/lib/followUp/validate';

export const FOLLOWUP_MODEL = 'gemini-3.5-flash-lite';

const generationSchema = z.object({
  message: z.string().describe('The follow-up message text. Always required.'),
  advice: z
    .enum(['send', 'caution'])
    .describe('"caution" if the author seems to have declined or you doubt a message is welcome, else "send"'),
  adviceReason: z.string().optional().describe('One sentence explaining a "caution" advice'),
});

export type GenerateFollowUpResult =
  | { status: 'send'; message: string; caution?: string; model: string }
  | { status: 'error'; reason: string };

export type FollowUpInvoker = (prompt: string) => Promise<RawGeneration>;

const defaultInvoker: FollowUpInvoker = async (prompt) => {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new Error('Gemini API key is not configured');

  const model = createGeminiModel({
    apiKey,
    model: FOLLOWUP_MODEL,
    temperature: 0.5,
  }).withStructuredOutput(generationSchema);

  return (await model.invoke([new HumanMessage(prompt)])) as RawGeneration;
};

/**
 * Write a follow-up draft. The model never refuses: it returns a message plus an optional
 * caution for the human reviewer. Every draft is validated deterministically; one corrective
 * retry is made on a rule violation. Never throws: failures come back as `status: 'error'`
 * so the caller can retry on a later sweep.
 *
 * `invoke` can be injected (tests, alternative models).
 */
export async function generateFollowUp(
  input: Omit<FollowUpPromptInput, 'retryFeedback'>,
  invoke: FollowUpInvoker = defaultInvoker
): Promise<GenerateFollowUpResult> {
  const previousAgentMessages = [
    ...input.messages.filter((m) => m.role === 'agent').map((m) => m.content || ''),
    ...(input.previousFollowUpText ? [input.previousFollowUpText] : []),
  ].filter(Boolean);

  let retryFeedback: string | null = null;
  let lastReason = 'unknown';

  for (let attempt = 0; attempt < 2; attempt++) {
    let raw: RawGeneration;
    try {
      raw = await invoke(buildFollowUpPrompt({ ...input, retryFeedback }));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { status: 'error', reason: `model_call_failed: ${message}`.slice(0, 300) };
    }

    const decision = finalizeGeneration(raw, previousAgentMessages, { seenStatus: input.seenStatus });
    if (decision.status === 'send') {
      return { status: 'send', message: decision.message, caution: decision.caution, model: FOLLOWUP_MODEL };
    }

    lastReason = decision.reason;
    retryFeedback = decision.reason;
  }

  return { status: 'error', reason: `invalid_draft: ${lastReason}` };
}
