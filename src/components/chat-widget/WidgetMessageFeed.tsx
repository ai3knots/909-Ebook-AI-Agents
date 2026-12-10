'use client';

import React from 'react';
import { User, FileText, ExternalLink } from 'lucide-react';
import { resolveAttachmentUrl } from '@/lib/attachmentHelper';
import { LiveChatAdvisorPersona } from '@/lib/liveChatAdvisorConfig';
import { AgentAvatar } from './WidgetHeader';
import { linkifyText } from './linkify';
import { isVisibleWidgetMessage } from './widgetBrowserHelpers';
import type { Message, WidgetAttachment } from './types';

function renderFormattedMessage(text: string, isUser: boolean, isAdmin = false) {
  if (!text) return null;
  const sanitizedText = text
    .replace(/([a-zA-Z0-9])\s*[—–]\s*([a-zA-Z0-9])/g, '$1, $2')
    .replace(/\s*[—–]\s*/g, ' - ');
  const lines = sanitizedText.split('\n');
  const linkClass = `underline underline-offset-2 break-all font-semibold ${isUser ? 'text-white' : 'text-blue-600 hover:text-blue-800'}`;

  return (
    <div className="space-y-1 leading-relaxed break-words">
      {lines.map((line, lineIdx) => {
        const cleanBulletLine = line.replace(/^[\*\-]\s+/, '• ');
        const parts = cleanBulletLine.split(/(\*\*[^*]+?\*\*)/g);

        return (
          <p key={lineIdx} className={cleanBulletLine.trim().startsWith('•') ? 'pl-2' : ''}>
            {parts.map((part, partIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                const boldText = part.slice(2, -2).replace(/\*/g, '');
                return (
                  <strong
                    key={partIdx}
                    className={`font-bold ${
                      isUser
                        ? 'text-white'
                        : isAdmin
                          ? 'text-indigo-950 font-black'
                          : 'text-slate-900'
                    }`}
                  >
                    {linkifyText(boldText, linkClass)}
                  </strong>
                );
              }
              return <span key={partIdx}>{linkifyText(part.replace(/\*/g, ''), linkClass)}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

function MessageAttachments({
  attachments,
  isUser,
}: {
  attachments: WidgetAttachment[];
  isUser: boolean;
}) {
  return (
    <div className="mb-2 space-y-1.5">
      {attachments.map((att, attIdx) => {
        const isImg = att.type === 'image' || /\.(jpeg|jpg|gif|png|webp)$/i.test(att.url || '');
        const isAudio =
          att.type === 'audio' || /\.(mp3|wav|ogg|m4a|aac|webm|opus|flac)$/i.test(att.url || '');
        const isVideo = att.type === 'video' || /\.(mp4|mov|webm)$/i.test(att.url || '');
        const resolvedAttUrl = resolveAttachmentUrl(att.url);

        if (isImg) {
          return (
            <a
              key={attIdx}
              href={resolvedAttUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block overflow-hidden rounded-xl border border-white/20 shadow-sm relative group"
              title={att.name || 'View full image'}
            >
              <img
                src={resolvedAttUrl}
                alt={att.name || 'Shared Artwork'}
                className="max-h-52 w-auto rounded-xl object-contain bg-black/10 hover:opacity-95"
              />
            </a>
          );
        }

        if (isAudio) {
          return (
            <audio key={attIdx} controls src={resolvedAttUrl} className="w-full max-w-[240px] h-9" />
          );
        }

        if (isVideo) {
          return (
            <video
              key={attIdx}
              controls
              src={resolvedAttUrl}
              className="max-h-52 w-full rounded-xl bg-black"
            />
          );
        }

        return (
          <a
            key={attIdx}
            href={resolvedAttUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
              isUser
                ? 'bg-black/15 hover:bg-black/25 border-white/25 text-white'
                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate flex-1">{att.name || 'Document'}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-75" />
          </a>
        );
      })}
    </div>
  );
}

export function WidgetMessageFeed({
  messages,
  advisorName,
  advisorPersona,
  hasAdvisorJoined,
  isAgentTyping,
  hasUserReplied,
  isCalling,
  showTimestamps,
  messagesEndRef,
  onSelectOption,
}: {
  messages: Message[];
  advisorName: string;
  advisorPersona: LiveChatAdvisorPersona;
  hasAdvisorJoined: boolean;
  isAgentTyping: boolean;
  hasUserReplied: boolean;
  isCalling: boolean;
  showTimestamps: boolean;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  onSelectOption: (option: string) => void;
}) {
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#F8FAFC]">
      {(hasAdvisorJoined || messages.length > 0 || isAgentTyping) && (
        <div className="flex items-center justify-center my-1 animate-in fade-in duration-300">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-200/80 text-slate-600 text-[11px] font-semibold shadow-2xs border border-slate-300/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>{advisorName || 'Michael'} joined this chat</span>
          </span>
        </div>
      )}

      {messages.filter(isVisibleWidgetMessage).map((msg) => {
        const isUser = msg.role === 'user';
        const isAdmin = msg.role === 'admin';
        const rawMsgText = (msg.text || (msg as any).content || '').trim();
        const hasAtts = Boolean(msg.attachments && msg.attachments.length > 0);
        const isPlaceholderOnly =
          hasAtts &&
          (/^\[(sent|shared) (an )?(image|attachment|document|file)[^\]]*\]$/i.test(rawMsgText) ||
            rawMsgText === 'Sent an attachment');

        return (
          <div key={msg.id} className="space-y-2">
            <div
              className={`group flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {isUser ? (
                <div className="w-8 h-8 rounded-full bg-slate-900 flex-shrink-0 flex items-center justify-center text-white shadow-sm mt-0.5 ring-2 ring-slate-800">
                  <User className="w-4 h-4 text-[color:var(--wt-accent-light)]" />
                </div>
              ) : (
                <AgentAvatar size="sm" persona={advisorPersona} />
              )}

              <div
                className={`relative max-w-[85%] rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed shadow-sm transition-all ${
                  isUser
                    ? 'bg-gradient-to-br from-[color:var(--wt-accent)] via-[color:var(--wt-accent-mid)] to-[color:var(--wt-accent-to)] text-white rounded-tr-xs shadow-[color:var(--wt-accent)]/20'
                    : 'bg-white text-slate-900 border border-slate-200/80 rounded-tl-xs shadow-slate-200/50'
                }`}
              >
                {hasAtts && <MessageAttachments attachments={msg.attachments!} isUser={isUser} />}
                {!isPlaceholderOnly && renderFormattedMessage(rawMsgText, isUser, isAdmin)}

                {(showTimestamps || (isUser && msg.seen)) && (
                  <div className="flex items-center justify-end mt-1 pt-0.5 gap-1">
                    {showTimestamps && (
                      <span
                        className={`text-[10px] font-medium ${
                          isUser ? 'text-[color:var(--wt-bubble-meta)]/80' : 'text-slate-400'
                        }`}
                      >
                        {msg.timestamp}
                      </span>
                    )}
                    {isUser && msg.seen && (
                      <span
                        className="text-[10px] font-bold text-[color:var(--wt-bubble-meta)]/90 ml-0.5"
                        title="Seen by consultant"
                      >
                        ✓✓
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {msg.options && msg.options.length > 0 && !hasUserReplied && (
              <div className="pl-10 flex flex-wrap gap-1.5 pt-1 animate-in fade-in slide-in-from-top-1 duration-200">
                {msg.options.map((option, optIdx) => (
                  <button
                    key={optIdx}
                    onClick={() => onSelectOption(option)}
                    disabled={isCalling}
                    className={`px-3.5 py-1.5 rounded-xl bg-white ${
                      advisorPersona === 'alex'
                        ? 'hover:bg-blue-600 hover:border-blue-600'
                        : 'hover:bg-[color:var(--wt-accent)] hover:border-[color:var(--wt-accent)]'
                    } text-slate-700 hover:text-white text-xs font-bold border border-slate-200 shadow-xs transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer`}
                  >
                    <span>{option}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {isAgentTyping && (
        <div className="flex items-start gap-2.5 animate-in fade-in duration-200">
          <AgentAvatar size="sm" persona={advisorPersona} />
          <div className="bg-white border border-slate-200/80 rounded-2xl rounded-tl-xs px-4 py-3 shadow-sm flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[color:var(--wt-accent)] animate-bounce" />
            <span className="w-2 h-2 rounded-full bg-[color:var(--wt-accent-to)] animate-bounce [animation-delay:0.2s]" />
            <span className="w-2 h-2 rounded-full bg-[color:var(--wt-accent-light)] animate-bounce [animation-delay:0.4s]" />
            <span className="text-[11px] text-slate-400 font-medium ml-1.5">
              {advisorName} is typing...
            </span>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} />
    </div>
  );
}
