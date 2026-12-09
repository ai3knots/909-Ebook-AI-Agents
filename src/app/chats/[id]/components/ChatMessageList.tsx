'use client';

import React from 'react';
import ChatMessageItem from './ChatMessageItem';

interface ChatMessageListProps {
  messages: any[];
  authorName: string;
  profilePic?: string | null;
  platform: 'messenger' | 'instagram' | 'web';
  lastSeenAt?: string | Date | null;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  onToggleReaction?: (messageIndex: number, mid: string | undefined, emoji: string) => void;
}

export default function ChatMessageList({
  messages,
  authorName,
  profilePic,
  platform,
  lastSeenAt,
  messagesEndRef,
  onToggleReaction,
}: ChatMessageListProps) {
  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  // Cumulative Seen boundary + lastSeenAt watermark
  let lastSeenCutoffIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const isOut = m?.role === 'admin' || m?.role === 'agent' || m?.role === 'assistant';
    if (m?.role === 'user' || (isOut && Boolean(m?.seen))) {
      lastSeenCutoffIdx = i;
      break;
    }
  }

  let lastSeenOutboundIdx = -1;
  const seenEpoch = lastSeenAt ? new Date(lastSeenAt).getTime() : 0;

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const isOut = m?.role === 'admin' || m?.role === 'agent' || m?.role === 'assistant';
    if (!isOut) continue;
    const msgEpoch = m.timestamp ? new Date(m.timestamp).getTime() : 0;
    const msgSeen =
      Boolean(m.seen) ||
      i < lastSeenCutoffIdx ||
      (seenEpoch > 0 && msgEpoch > 0 && msgEpoch <= seenEpoch);
    if (msgSeen) {
      lastSeenOutboundIdx = i;
      break;
    }
  }

  return (
    <div
      className={`flex-1 p-4 sm:p-6 space-y-4 overflow-y-auto max-h-[580px] ${
        isMessenger ? 'bg-[#F9FAFB]' : isInstagram ? 'bg-[#FAFAFA]' : 'bg-[#FAFBFD]'
      }`}
    >
      {messages.length === 0 ? (
        <div className="text-center py-20 text-slate-400 text-xs">
          No transcript messages recorded yet.
        </div>
      ) : (
        messages.map((msg: any, idx: number) => {
          if (msg.role === 'system') {
            return (
              <div key={`${msg.timestamp || idx}-${idx}`} className="flex justify-center my-2">
                <span className="text-[11px] text-slate-500 italic bg-slate-100 py-1 px-3.5 rounded-full border border-slate-200 shadow-2xs">
                  {msg.content || msg.text}
                </span>
              </div>
            );
          }
          const isOutbound = msg.role === 'admin' || msg.role === 'agent' || msg.role === 'assistant';
          const msgEpoch = msg.timestamp ? new Date(msg.timestamp).getTime() : 0;
          const isSeen =
            Boolean(msg.seen) ||
            (isOutbound && idx < lastSeenCutoffIdx) ||
            (isOutbound && seenEpoch > 0 && msgEpoch > 0 && msgEpoch <= seenEpoch);
          const isLastSeen = idx === lastSeenOutboundIdx;
          const effectiveSeenAt =
            msg.seenAt ||
            (idx < lastSeenCutoffIdx ? messages[lastSeenCutoffIdx]?.seenAt || messages[lastSeenCutoffIdx]?.timestamp : undefined) ||
            lastSeenAt ||
            msg.timestamp;

          return (
            <ChatMessageItem
              key={`${msg.timestamp || idx}-${idx}`}
              message={msg}
              authorName={authorName}
              profilePic={profilePic}
              platform={platform}
              isSeen={isSeen}
              isLastSeen={isLastSeen}
              seenAt={effectiveSeenAt}
              onToggleReaction={(emoji) => onToggleReaction?.(idx, msg.mid, emoji)}
            />
          );
        })
      )}
      <div ref={messagesEndRef} />
    </div>
  );
}
