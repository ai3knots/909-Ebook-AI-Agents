'use client';

import React, { useMemo } from 'react';
import { ExternalLink, FileText, Check, CheckCheck, Smile } from 'lucide-react';
import ChatAudioPlayer from './ChatAudioPlayer';

export function formatSeenTime(dateInput?: string | Date | null): string {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const estKey = (dt: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
  if (estKey(d) === estKey(now)) {
    return `${d.toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })} EST`;
  }
  return `${d.toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
  })} ${d.toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })} EST`;
}

/**
 * Checks if a string contains exclusively 1 to 3 unicode emojis
 */
export function isPureEmojiText(text?: string | null): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (trimmed.length > 12) return false;
  // Match standard emojis and modifiers
  const emojiRegex = /^(\p{Extended_Pictographic}|\u200d|\ufe0f|\s)+$/u;
  return emojiRegex.test(trimmed);
}

export function renderFormattedMessage(text: string, isUser: boolean, isAdmin = false) {
  if (!text) return null;
  const lines = text.split('\n');

  return (
    <div className="space-y-1 leading-relaxed">
      {lines.map((line, lineIdx) => {
        const cleanBulletLine = line.replace(/^[\*\-]\s+/, '• ');
        const parts = cleanBulletLine.split(/(\*\*[^*]+?\*\*)/g);

        return (
          <p key={lineIdx} className={cleanBulletLine.trim().startsWith('•') ? 'pl-2' : ''}>
            {parts.map((part, partIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                const boldText = part.slice(2, -2).replace(/\*/g, '');
                return (
                  <strong key={partIdx} className={`font-bold ${!isUser || isAdmin ? 'text-inherit' : 'text-slate-900'}`}>
                    {boldText}
                  </strong>
                );
              }
              const cleanPart = part.replace(/\*/g, '');
              return <span key={partIdx}>{cleanPart}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

const QUICK_HOVER_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '👏'];

interface ChatMessageItemProps {
  message: any;
  authorName: string;
  profilePic?: string | null;
  platform: 'messenger' | 'instagram' | 'web';
  isSeen?: boolean;
  isLastSeen?: boolean;
  seenAt?: string | Date | null;
  onToggleReaction?: (emoji: string) => void;
}

export default function ChatMessageItem({
  message,
  authorName,
  profilePic,
  platform,
  isSeen = false,
  isLastSeen = false,
  seenAt,
  onToggleReaction,
}: ChatMessageItemProps) {
  const isUser = message.role === 'user';
  const isAdmin = message.role === 'admin';
  const isOutbound = !isUser; // Sender side (AI Advisor + Human Admin) aligns RIGHT; Visitor aligns LEFT
  const timestamp = message.timestamp
    ? `${new Date(message.timestamp).toLocaleTimeString('en-US', {
        timeZone: 'America/New_York',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })} EST`
    : '';

  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  const label = isUser
    ? authorName || 'Customer'
    : isAdmin
    ? 'CRM Admin'
    : 'AI Advisor (MPH)';

  // Attachments classification
  const rawAttachments: any[] = Array.isArray(message.attachments) ? message.attachments : [];
  const stickerAttachment = rawAttachments.find(
    (att) => att.name === 'Sticker' || att.url?.includes('sticker') || message.content === '[Sticker]'
  );
  const isSticker = Boolean(stickerAttachment && stickerAttachment.url);

  // Pure single/triple emoji message (render large without bubble pill)
  const isPureEmoji = !isSticker && rawAttachments.length === 0 && isPureEmojiText(message.content);

  // Group reactions for docked pill display
  const rawReactions: any[] = Array.isArray(message.reactions) ? message.reactions : [];
  const groupedReactions = useMemo(() => {
    const map = new Map<string, { emoji: string; count: number; hasAdminReacted: boolean }>();
    for (const r of rawReactions) {
      if (!r.emoji) continue;
      const existing = map.get(r.emoji) || { emoji: r.emoji, count: 0, hasAdminReacted: false };
      existing.count += 1;
      if (r.by === 'admin') existing.hasAdminReacted = true;
      map.set(r.emoji, existing);
    }
    return Array.from(map.values());
  }, [rawReactions]);

  return (
    <div
      className={`group relative flex items-end gap-2.5 ${
        isOutbound ? 'flex-row-reverse' : 'flex-row'
      }`}
    >
      {/* Avatar */}
      {isUser ? (
        profilePic ? (
          <div
            className={`p-0.5 rounded-full shrink-0 ${
              isInstagram ? 'bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888]' : ''
            }`}
          >
            <img
              src={profilePic}
              alt={authorName || 'User'}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover shrink-0 shadow-xs ring-1 ring-slate-200"
            />
          </div>
        ) : (
          <div
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex-shrink-0 flex items-center justify-center text-white text-[11px] font-black shadow-xs ${
              isInstagram
                ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600'
                : isMessenger
                ? 'bg-[#0084FF]'
                : 'bg-slate-900'
            }`}
          >
            {(authorName || 'U').charAt(0).toUpperCase()}
          </div>
        )
      ) : isAdmin ? (
        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex-shrink-0 bg-indigo-600 flex items-center justify-center text-white text-[11px] font-black shadow-xs ring-1 ring-indigo-300">
          A
        </div>
      ) : (
        <div
          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex-shrink-0 flex items-center justify-center text-white text-[11px] font-black shadow-xs ${
            isMessenger
              ? 'bg-[#0084FF]'
              : isInstagram
              ? 'bg-gradient-to-tr from-[#833ab4] to-[#fd1d1d]'
              : 'bg-gradient-to-br from-amber-500 to-orange-600'
          }`}
        >
          <span>E</span>
        </div>
      )}

      {/* Bubble Container with Reactions & Seen Footer */}
      <div
        className={`relative flex flex-col max-w-[85%] sm:max-w-[78%] ${
          isOutbound ? 'items-end' : 'items-start'
        }`}
      >
        {/* On-Hover Floating Quick Reaction Bar (Meta / Slack style) */}
        <div
          className={`absolute -top-7 opacity-0 group-hover:opacity-100 transition-all duration-150 z-30 flex items-center gap-0.5 bg-white/95 backdrop-blur-md px-1.5 py-0.5 rounded-full shadow-lg border border-slate-200/90 ${
            isOutbound ? 'right-2' : 'left-2'
          }`}
        >
          {QUICK_HOVER_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onToggleReaction?.(emoji)}
              className="text-sm p-1 hover:scale-130 transition-transform hover:bg-slate-100 rounded-full cursor-pointer leading-none active:scale-95"
              title={`React ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>

        {/* Message Rendering: Sticker VS Pure Emoji VS Standard Bubble */}
        {isSticker ? (
          /* Meta Standard Native Sticker Rendering (Transparent, Borderless Asset) */
          <div className="relative group/sticker py-1 my-0.5 select-none">
            <img
              src={stickerAttachment.url}
              alt="Messenger Sticker"
              className="max-h-36 max-w-[155px] sm:max-w-[180px] object-contain drop-shadow-md hover:scale-105 transition-transform duration-200"
              title={`Sticker sent by ${label}`}
            />
            {timestamp && (
              <span className="block text-[9px] text-slate-400 font-medium mt-1 text-center">
                {timestamp}
              </span>
            )}
          </div>
        ) : isPureEmoji ? (
          /* Meta Standard Large Emoji Display (No bulky pill container) */
          <div className="relative py-1 my-0.5 select-all">
            <span className="text-4xl leading-tight inline-block hover:scale-110 transition-transform">
              {message.content}
            </span>
            {timestamp && (
              <span className="block text-[9px] text-slate-400 font-medium mt-1 text-center">
                {timestamp}
              </span>
            )}
          </div>
        ) : (
          /* Standard Message Bubble (Visitor LEFT, Sender/Admin/AI RIGHT) */
          <div
            className={`relative w-full px-4 py-2.5 text-sm leading-relaxed shadow-2xs transition-all ${
              isUser
                ? isMessenger
                  ? 'bg-[#E4E6EB] text-[#050505] rounded-3xl rounded-bl-xs'
                  : isInstagram
                  ? 'bg-[#EFEFEF] text-[#262626] rounded-3xl rounded-bl-xs'
                  : 'bg-white text-slate-900 border border-slate-200/90 rounded-2xl rounded-bl-xs shadow-slate-200/50'
                : isAdmin
                ? isMessenger
                  ? 'bg-[#0084FF] text-white rounded-3xl rounded-br-xs shadow-blue-500/20'
                  : isInstagram
                  ? 'bg-gradient-to-r from-[#6366f1] via-[#a855f7] to-[#ec4899] text-white rounded-3xl rounded-br-xs shadow-purple-500/20'
                  : 'bg-indigo-600 text-white rounded-2xl rounded-br-xs shadow-indigo-500/20'
                : isMessenger
                ? 'bg-gradient-to-r from-[#0084FF] to-[#0099FF] text-white rounded-3xl rounded-br-xs shadow-blue-500/20'
                : isInstagram
                ? 'bg-gradient-to-r from-[#833ab4] via-[#c13584] to-[#fd1d1d] text-white rounded-3xl rounded-br-xs shadow-purple-500/20'
                : 'bg-gradient-to-br from-amber-500 to-orange-600 text-white rounded-2xl rounded-br-xs shadow-amber-500/20'
            }`}
          >
            {/* Bubble metadata header */}
            <div className="flex items-center justify-between gap-3 mb-1">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isUser ? 'text-slate-500' : 'text-white/85'
                }`}
              >
                {label}
              </span>
              <div className="flex items-center gap-1.5">
                {timestamp && (
                  <span
                    className={`text-[10px] ${
                      isUser ? 'text-slate-400' : 'text-white/75'
                    }`}
                  >
                    {timestamp}
                  </span>
                )}
                {!isUser && (
                  isSeen ? (
                    <span
                      className="inline-flex items-center gap-0.5 text-[9px] text-emerald-200 font-bold"
                      title={`Seen by ${authorName || 'Author'}`}
                    >
                      <CheckCheck className="w-3 h-3 text-emerald-300" />
                      <span>Seen</span>
                    </span>
                  ) : (
                    <span
                      className="inline-flex items-center gap-0.5 text-[9px] text-white/60 font-medium"
                      title="Sent / Delivered"
                    >
                      <Check className="w-3 h-3" />
                      <span>Sent</span>
                    </span>
                  )
                )}
              </div>
            </div>

            {/* Non-Sticker Attachments rendering */}
            {rawAttachments.length > 0 && (
              <div className="mb-2 space-y-2">
                {rawAttachments.map((att: any, attIdx: number) => {
                  const isAudio =
                    att.type === 'audio' ||
                    Boolean(att.url?.match(/\.(mp3|wav|ogg|m4a|aac|webm|opus|flac)/i));

                  if (isAudio) {
                    return (
                      <ChatAudioPlayer
                        key={attIdx}
                        url={att.url}
                        name={att.name || 'Voice Message'}
                        isUser={isUser}
                        isAdmin={isAdmin}
                        platform={platform}
                      />
                    );
                  }

                  if (att.type === 'image' || att.url?.match(/\.(jpeg|jpg|gif|png|webp)/i)) {
                    return (
                      <a
                        key={attIdx}
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-xl border border-white/20 shadow-sm group/img relative"
                        title="View full attachment"
                      >
                        <img
                          src={att.url}
                          alt={att.name || 'Attachment'}
                          className="max-h-64 w-auto rounded-xl object-contain bg-black/10 group-hover/img:scale-[1.02] transition-transform duration-200"
                        />
                        <div className="absolute bottom-1 right-1 bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded backdrop-blur-xs flex items-center gap-1">
                          <ExternalLink className="w-2.5 h-2.5" />
                          <span>Full View</span>
                        </div>
                      </a>
                    );
                  }

                  return (
                    <a
                      key={attIdx}
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 p-2.5 rounded-xl bg-black/10 hover:bg-black/20 border border-white/20 text-xs font-bold transition-all"
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1">{att.name || 'Document Attachment'}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  );
                })}
              </div>
            )}

            {/* Message Text Content */}
            {(() => {
              const hasAtts = rawAttachments.length > 0;
              const isPlaceholder =
                message.content === '[Shared an image]' ||
                message.content === '[Shared an audio]' ||
                message.content === '[Voice note / Audio]' ||
                message.content === '[Shared a document]' ||
                message.content === '[Shared a video]' ||
                message.content === '[Sticker]' ||
                message.content === 'Sent an attachment';

              if (hasAtts && isPlaceholder) return null;
              return renderFormattedMessage(message.content, isUser, isAdmin);
            })()}
          </div>
        )}

        {/* Docked Reaction Badges (Meta / Intercom style) */}
        {groupedReactions.length > 0 && (
          <div
            className={`flex items-center gap-1 mt-1 z-20 flex-wrap ${
              isOutbound ? 'justify-end' : 'justify-start'
            }`}
          >
            {groupedReactions.map(({ emoji, count, hasAdminReacted }) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onToggleReaction?.(emoji)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border shadow-xs transition-all hover:scale-110 cursor-pointer active:scale-95 ${
                  hasAdminReacted
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 ring-1 ring-indigo-200'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
                title={hasAdminReacted ? `You reacted with ${emoji} (click to remove)` : `${count} reaction(s)`}
              >
                <span>{emoji}</span>
                {count > 1 && (
                  <span className="text-[10px] font-semibold text-slate-500">{count}</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Messenger-style "Seen" indicator below the latest seen outbound turn */}
        {!isUser && isLastSeen && (
          <div
            className={`flex items-center gap-1.5 mt-1 px-1 select-none text-[11px] font-medium text-slate-500 animate-fadeIn ${
              isOutbound ? 'justify-end' : 'justify-start'
            }`}
          >
            <span className="text-[10px] text-slate-400 font-semibold">
              Seen {seenAt ? formatSeenTime(seenAt) : ''}
            </span>
            {profilePic ? (
              <img
                src={profilePic}
                alt={authorName || 'Seen'}
                className="w-3.5 h-3.5 rounded-full object-cover ring-1 ring-slate-300 shadow-2xs"
                title={`Seen by ${authorName || 'Customer'} ${seenAt ? formatSeenTime(seenAt) : ''}`}
              />
            ) : (
              <div
                className="w-3.5 h-3.5 rounded-full bg-[#0084FF] text-white text-[8px] font-black flex items-center justify-center ring-1 ring-white shadow-2xs"
                title={`Seen by ${authorName || 'Customer'}`}
              >
                {(authorName || 'U').charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
