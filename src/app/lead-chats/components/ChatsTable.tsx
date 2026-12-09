import React from 'react';
import { MessageCircle } from 'lucide-react';
import { Badge, EmptyState } from '@/components/ui';
import type { InboxChatSummary } from '@/services/leadChat/leadChatInbox.service';
import {
  chatVisitorName,
  hasCapturedLead,
  isChatOnline,
  leadFullName,
  leadPhone,
  shortPageUrl,
  timeAgo,
} from '../inboxFormat';

function ChatRow({
  chat,
  nowMs,
  onOpen,
}: {
  chat: InboxChatSummary;
  nowMs: number;
  onOpen: (chat: InboxChatSummary) => void;
}) {
  const online = isChatOnline(chat, nowMs);
  const captured = hasCapturedLead(chat);
  const preview = chat.lastMessage?.content || 'No messages yet';

  return (
    <tr onClick={() => onOpen(chat)} className="cursor-pointer hover:bg-slate-50/80 transition-colors">
      <td className="py-3 px-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <span className={`w-2 h-2 rounded-full ${online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
          {chatVisitorName(chat)}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-400">
          {[chat.city, chat.country].filter(Boolean).join(', ')}
        </div>
      </td>
      <td className="py-3 px-4 max-w-[320px]">
        <p className="truncate text-sm text-slate-700">{preview}</p>
        <p className="mt-0.5 text-[11px] text-slate-400">{chat.messageCount} messages</p>
      </td>
      <td className="py-3 px-4 max-w-[220px]">
        <p className="truncate text-xs text-slate-500" title={chat.pageUrl}>
          {shortPageUrl(chat.pageUrl)}
        </p>
      </td>
      <td className="py-3 px-4">
        {captured ? (
          <Badge tone="success" title={chat.lead?.email || ''}>
            {leadFullName(chat.lead) || 'Lead'} {leadPhone(chat.lead) && `• ${leadPhone(chat.lead)}`}
          </Badge>
        ) : chat.agentEnabled === false ? (
          <Badge tone="indigo">Human replying</Badge>
        ) : (
          <Badge tone="neutral">Chatting</Badge>
        )}
      </td>
      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{timeAgo(chat.updatedAt, nowMs)}</td>
    </tr>
  );
}

export default function ChatsTable({
  chats,
  nowMs,
  onOpen,
}: {
  chats: InboxChatSummary[];
  nowMs: number;
  onOpen: (chat: InboxChatSummary) => void;
}) {
  if (chats.length === 0) {
    return (
      <EmptyState
        icon={<MessageCircle className="w-6 h-6" />}
        title="No chats yet"
        description="Website visitors who open the chat will appear here in real time."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
            <th className="py-2.5 px-4 font-bold">Visitor</th>
            <th className="py-2.5 px-4 font-bold">Last message</th>
            <th className="py-2.5 px-4 font-bold">Page</th>
            <th className="py-2.5 px-4 font-bold">Status</th>
            <th className="py-2.5 px-4 font-bold">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {chats.map((chat) => (
            <ChatRow key={chat._id} chat={chat} nowMs={nowMs} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
