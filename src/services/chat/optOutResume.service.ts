import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { isOptOutOrStopMessage } from '@/lib/optOut';

/** chatOutcome every channel writes when the user says STOP (see the agents' opt-out fast paths). */
export const OPT_OUT_CHAT_OUTCOME = 'Opted Out / Unsubscribed';

/**
 * STOP pauses the bot for that chat; it must not silence it forever. When the same user writes
 * again (anything that is not another STOP), the AI replies again.
 *
 * Only chats paused by an opt-out are resumed: a human takeover sets chatOutcome 'Human Takeover',
 * so the conditional update never touches it. Atomic, so two quick messages resume it once.
 * Returns true when the chat was switched back on.
 */
export async function resumeAgentAfterOptOut(
  chatLogId: string | mongoose.Types.ObjectId | undefined,
  incomingText: string
): Promise<boolean> {
  if (!chatLogId || isOptOutOrStopMessage(incomingText || '')) return false;
  try {
    await connectDB();
    const result = await ChatLogModel.updateOne(
      { _id: chatLogId, agentEnabled: false, chatOutcome: OPT_OUT_CHAT_OUTCOME },
      { $set: { agentEnabled: true, chatStatus: 'ongoing', updatedAt: new Date() }, $unset: { chatOutcome: '' } }
    );
    if (result.modifiedCount > 0) {
      console.log(`▶️ [Opt-out] User wrote again after STOP; AI replies resumed for chat ${String(chatLogId)}.`);
      return true;
    }
  } catch (error) {
    console.error('[Opt-out] Could not resume chat after STOP:', error);
  }
  return false;
}
