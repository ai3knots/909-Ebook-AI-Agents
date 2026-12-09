import { HumanMessage, type BaseMessage } from '@langchain/core/messages';
import type { IChatMessage } from '@/models/ChatLog';

type VisitorContent = string | Array<{ type: string; text?: string; image_url?: { url: string } }>;

const isSystemEvent = (text: string) => text.startsWith('[SYSTEM_EVENT');

/**
 * Several visitor bubbles in a row are one question ("Do I have to pay all of this" + "altogether"),
 * so they reach the agent as a single message.
 */
export function pushMergedVisitorTurn(history: BaseMessage[], userContent: VisitorContent): void {
  const currentText: string = typeof userContent === 'string' ? userContent : userContent[0]?.text || '';
  const earlier: string[] = [];
  // Internal notices (e.g. a missed call) are not part of the visitor's question and stay on their own.
  while (!isSystemEvent(currentText) && history.length && history[history.length - 1]._getType() === 'human') {
    const text = String(history.pop()!.content).trim();
    if (text && !currentText.includes(text)) earlier.unshift(text);
  }
  const merged = [...earlier, currentText].filter(Boolean).join('\n');
  const content = typeof userContent === 'string' ? merged : [{ type: 'text', text: merged }, ...userContent.slice(1)];
  history.push(new HumanMessage({ content }));
}

/** True when the visitor sent something new while we were still writing the reply to `answeredText`. */
export function isSupersededByNewerMessage(messages: IChatMessage[] | undefined, answeredText: string, turnStartedAt: number): boolean {
  if (isSystemEvent(answeredText)) return false;
  const last = [...(messages || [])].reverse().find((m) => m.role === 'user');
  if (!last?.content || !last.timestamp) return false;
  return new Date(last.timestamp).getTime() > turnStartedAt && !answeredText.includes(last.content.trim());
}
