import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import ChatLogModel from '@/models/ChatLog';
import { canViewBrand } from '@/lib/activeBrand';

/**
 * Dashboard guard: true when the signed-in user's brands include the chat's brand.
 * Used by chat actions (reply, takeover, delete) so a user of one brand can never act on
 * another brand's chats, even with a known chat id. Unknown ids return false.
 */
export async function canAccessChat(chatId: string): Promise<boolean> {
  if (!mongoose.Types.ObjectId.isValid(chatId)) return false;
  await connectDB();
  const chat = await ChatLogModel.findById(chatId).select('brand').lean<{ brand?: string }>();
  return Boolean(chat) && (await canViewBrand(chat?.brand));
}

/** Keeps only the chat ids the current user may act on (one query for the whole list). */
export async function filterAccessibleChatIds(chatIds: string[]): Promise<string[]> {
  const valid = chatIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (valid.length === 0) return [];
  await connectDB();
  const chats = await ChatLogModel.find({ _id: { $in: valid } }).select('brand').lean<Array<{ _id: unknown; brand?: string }>>();
  const allowed = await Promise.all(chats.map((chat) => canViewBrand(chat.brand)));
  return chats.filter((_, i) => allowed[i]).map((chat) => String(chat._id));
}
