import { z } from 'zod';
import { HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { createGeminiModel } from '@/lib/ai/gemini';
import { extractMessageText } from '../state';
import { keepRealDeclines } from './refusalCue';

/** LLM judgement (by meaning, over the whole chat) of where the contact / call ask stands. */
export const contactTimingSchema = z.object({
  reason: z.string().describe('One short sentence explaining the judgement.'),
  advisorAskCount: z
    .number()
    .describe('How many advisor turns asked for the visitor\'s email or phone, or invited them to a call, in any wording.'),
  declineMessages: z
    .array(z.string())
    .describe(
      'Quote EVERY visitor message in the whole chat that declines or puts off a call or sharing contact details ("not right now" to a call invite, "later", "let\'s chat here", "I want information first", "I would rather not share that"). NOT included: ignoring an invite and asking something else, or saying no to a plan, price or service. Empty if none.'
    ),
  latestMessageDeclines: z.boolean().describe('True if the LATEST visitor message declines or puts off a call or sharing contact details.'),
  askedAgainSinceFirstDecline: z
    .boolean()
    .describe('True if, AFTER the first decline, the advisor has already asked once more for email / phone / a call.'),
  leavingMessages: z
    .array(z.string())
    .describe(
      'Quote EVERY visitor message that signals they are wrapping up or stepping away without deciding ("let me think", "I will think about it", "I will visit your website", "talk later", "bye"). Empty if none.'
    ),
  latestMessageIsLeaving: z.boolean().describe('True if the LATEST visitor message is such a wrapping-up message.'),
  visitorWantsContactNow: z
    .boolean()
    .describe(
      'True if the latest visitor message (or their still-open request) asks for a call or to be contacted, accepts a call, or gives a callback day / time / time zone. Merely typing an email address is false.'
    ),
  visitorWantsPriceNow: z
    .boolean()
    .describe(
      'True if the LATEST visitor message is about money: it asks a cost, reacts to a price, asks about a discount, total or payment, or follows up on prices just given; OR they are now handing over contact details right after the advisor asked for them as the way to get the exact price they had asked for. False if their price question came earlier and was already answered (for example with a general range) and the talk has moved on, if they only state their own budget, if the advisor offered pricing they never asked for, or if they never asked.'
    ),
  goodMomentToAskAgain: z
    .boolean()
    .describe(
      'Matters after a decline, or after an invite the visitor ignored. True when asking once more would feel natural: since that ask the visitor has had two or three of their messages answered and is still chatting, or is clearly engaged (weighing a plan, price or next step). False right after the decline, on the very next message, or when they sound annoyed.'
    ),
});

export type ContactTiming = z.infer<typeof contactTimingSchema>;

const JUDGE_PROMPT = `You review a website live chat between a book publishing consultant (ADVISOR) and a visitor (VISITOR).
Judge only the contact / call situation, by meaning rather than keywords. Do not rush the visitor, but do not let an engaged conversation run on without ever asking again.`;

function buildTranscript(messages: BaseMessage[], maxTurns = 40): string {
  return messages
    .filter((m) => m._getType() === 'human' || m._getType() === 'ai')
    .map((m) => ({ who: m._getType() === 'human' ? 'VISITOR' : 'ADVISOR', text: extractMessageText(m).replace(/\s+/g, ' ').trim() }))
    .filter((t) => t.text)
    .slice(-maxTurns)
    .map((t) => `${t.who}: ${t.text.slice(0, 400)}`)
    .join('\n');
}

/** Returns null when there is nothing to judge yet or the model call fails (keyword fallback applies). */
export async function judgeContactTiming(messages: BaseMessage[], modelName: string): Promise<ContactTiming | null> {
  if (messages.filter((m) => m._getType() === 'human').length < 2) return null;
  try {
    const model = createGeminiModel({ model: modelName, temperature: 0 }).withStructuredOutput(contactTimingSchema);
    const timing = await model.invoke([new SystemMessage(JUDGE_PROMPT), new HumanMessage(buildTranscript(messages))]);
    const latest = [...messages].reverse().find((m) => m._getType() === 'human');
    return keepRealDeclines(timing, extractMessageText(latest));
  } catch (error) {
    console.warn('⚠️ [New Live Chat] Contact timing judge failed, using keyword fallback:', error);
    return null;
  }
}
