'use client';

import React from 'react';
import { ExternalLink, FileText, Loader2 } from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { resolveLiveChatAdvisorName } from '@/lib/liveChatAdvisorConfig';

interface DrawerChatTranscriptProps {
  chatDoc: any;
  runtimeConfig: NewLiveChatRuntimeConfig;
  isVisitorTyping: boolean;
  visitorTypingPreview: string;
  messagesScrollRef: React.RefObject<HTMLDivElement | null>;
  isNearBottomRef: React.MutableRefObject<boolean>;
  showJumpLatest: boolean;
  setShowJumpLatest: React.Dispatch<React.SetStateAction<boolean>>;
  onCancelPendingAiReply?: () => void;
}

function formatSafeChatTime(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    // Handle pre-formatted display strings like "04:18 PM" or "04:18 PM EST" without showing "Invalid Date"
    if (/^\d{1,2}:\d{2}(\s?[AP]M)?(\s?EST)?$/i.test(trimmed)) {
      return /\bEST$/i.test(trimmed) ? trimmed : `${trimmed} EST`;
    }
  }
  const d = new Date(raw as any);
  if (Number.isNaN(d.getTime())) {
    return typeof raw === 'string' && raw.trim() ? raw.trim() : '';
  }
  return `${d.toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })} EST`;
}

export default function DrawerChatTranscript({
  chatDoc,
  runtimeConfig,
  isVisitorTyping,
  visitorTypingPreview,
  messagesScrollRef,
  isNearBottomRef,
  showJumpLatest,
  setShowJumpLatest,
  onCancelPendingAiReply,
}: DrawerChatTranscriptProps) {
  const advisorName = resolveLiveChatAdvisorName(runtimeConfig?.advisorName);
  const msgList: any[] = Array.isArray(chatDoc.messages) ? chatDoc.messages : [];

  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());
  const hasPendingDelivery = msgList.some((m: any) => {
    const isOut = m?.role === 'agent' || m?.role === 'assistant';
    if (!isOut || !m?.deliverAt) return false;
    const dMs = new Date(m.deliverAt).getTime();
    return !Number.isNaN(dMs) && dMs > nowMs;
  });

  React.useEffect(() => {
    setNowMs(Date.now());
  }, [msgList.length]);

  React.useEffect(() => {
    if (!hasPendingDelivery) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(timer);
  }, [hasPendingDelivery]);

  // Cumulative Seen boundary: only consider delivered outbound messages or visitor replies sent after them.
  let lastSeenCutoffIdx = -1;
  for (let i = msgList.length - 1; i >= 0; i--) {
    const m = msgList[i];
    const isOut = m?.role === 'agent' || m?.role === 'assistant' || m?.role === 'admin';
    const dAt = m?.deliverAt ? new Date(m.deliverAt).getTime() : 0;
    const isUndelivered = isOut && m?.role !== 'admin' && dAt > nowMs;
    if (isUndelivered) continue;
    if (isOut && Boolean(m?.seen)) {
      lastSeenCutoffIdx = i;
      break;
    }
    if (m?.role === 'user') {
      const userTs = m?.timestamp ? new Date(m.timestamp).getTime() : 0;
      const prevMsg = i > 0 ? msgList[i - 1] : null;
      const prevTs = prevMsg?.deliverAt
        ? new Date(prevMsg.deliverAt).getTime()
        : prevMsg?.timestamp
          ? new Date(prevMsg.timestamp).getTime()
          : 0;
      if (!prevTs || !userTs || userTs >= prevTs) {
        lastSeenCutoffIdx = i;
        break;
      }
    }
  }
  const visitorSeenEpoch = chatDoc.visitorLastSeenAt
    ? new Date(chatDoc.visitorLastSeenAt).getTime()
    : 0;

  return (
    <>
      <div
        ref={messagesScrollRef}
        onScroll={(e) => {
          const target = e.currentTarget;
          const distFromBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
          isNearBottomRef.current = distFromBottom < 80;
          if (isNearBottomRef.current && showJumpLatest) {
            setShowJumpLatest(false);
          }
        }}
        className="p-4 space-y-3 max-h-[540px] overflow-y-auto relative scroll-smooth"
      >
        {msgList.length === 0 ? (
          <div className="text-center py-6 text-xs text-slate-400">
            Visitor landed on the website page and did not send any chat messages.
          </div>
        ) : (
          msgList.map((msg: any, idx: number) => {
            // UI Design Regulation (Req 15): Sender (AI Advisor / Admin) on RIGHT, Visitor on LEFT
            const isOutbound =
              msg.role === 'agent' || msg.role === 'assistant' || msg.role === 'admin';
            const isAdmin = msg.role === 'admin';
            const msgEpoch = msg.timestamp ? new Date(msg.timestamp).getTime() : 0;
            const deliverAtEpoch = msg.deliverAt ? new Date(msg.deliverAt).getTime() : 0;
            const isPendingDelivery = isOutbound && !isAdmin && deliverAtEpoch > nowMs;
            const remainingDeliverySec = isPendingDelivery
              ? Math.max(1, Math.ceil((deliverAtEpoch - nowMs) / 1000))
              : 0;
            const isMsgSeen =
              isOutbound &&
              !isPendingDelivery &&
              (Boolean(msg.seen) ||
                idx < lastSeenCutoffIdx ||
                (visitorSeenEpoch > 0 && msgEpoch > 0 && msgEpoch <= visitorSeenEpoch));
            const effectiveSeenAt =
              msg.seenAt ||
              (idx < lastSeenCutoffIdx ? msgList[lastSeenCutoffIdx]?.seenAt || msgList[lastSeenCutoffIdx]?.timestamp : undefined) ||
              chatDoc.visitorLastSeenAt ||
              msg.timestamp;
            return (
              <div
                key={idx}
                className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'} space-y-1`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${isOutbound
                      ? isAdmin
                        ? 'bg-indigo-600 text-white rounded-br-xs shadow-xs'
                        : isPendingDelivery
                          ? 'bg-gradient-to-r from-amber-500/85 to-orange-600/85 text-white font-medium rounded-br-xs shadow-xs border-2 border-dashed border-amber-200'
                          : 'bg-gradient-to-r from-amber-500 to-orange-600 text-white font-medium rounded-br-xs shadow-xs'
                      : 'bg-slate-100 text-slate-800 border border-slate-200/80 rounded-bl-xs'
                    }`}
                >
                  {isPendingDelivery && (
                    <div className="text-[10px] font-bold text-amber-100 bg-black/15 px-2 py-1 rounded-md mb-1.5 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        <span>
                          {advisorName} is typing this to visitor... (sending in {remainingDeliverySec}s)
                        </span>
                      </div>
                      {onCancelPendingAiReply && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancelPendingAiReply();
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-extrabold shadow-2xs transition-colors cursor-pointer"
                          title="Cancel this message before it sends and take over chat"
                        >
                          ✕ Cancel &amp; Take Over
                        </button>
                      )}
                    </div>
                  )}
                  {isAdmin && (
                    <div className="text-[10px] font-bold text-indigo-100 mb-1 flex items-center gap-1">
                      <span>👤 Human Consultant (Admin Reply)</span>
                    </div>
                  )}
                  {Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                    <div className="mb-1.5 space-y-1.5">
                      {msg.attachments.map((att: any, aIdx: number) => {
                        const isImg =
                          att.type === 'image' ||
                          /\.(jpeg|jpg|png|gif|webp)$/i.test(att.url || '');
                        const isAudio =
                          att.type === 'audio' ||
                          /\.(mp3|wav|ogg|m4a|webm)$/i.test(att.url || '');
                        if (isImg) {
                          return (
                            <a
                              key={aIdx}
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block overflow-hidden rounded-xl border border-black/10"
                            >
                              <img
                                src={att.url}
                                alt={att.name || 'Attachment'}
                                className="max-h-48 w-auto rounded-xl object-contain bg-black/5"
                              />
                            </a>
                          );
                        }
                        if (isAudio) {
                          return (
                            <audio
                              key={aIdx}
                              controls
                              src={att.url}
                              className="w-full max-w-[220px] h-8"
                            />
                          );
                        }
                        return (
                          <a
                            key={aIdx}
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/10 hover:bg-black/15 text-[11px] font-bold"
                          >
                            <FileText className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[180px]">{att.name || 'Attachment'}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        );
                      })}
                    </div>
                  )}
                  {(() => {
                    const rawText = (msg.content || msg.text || '').trim();
                    const hasAtts = Array.isArray(msg.attachments) && msg.attachments.length > 0;
                    const isPlaceholder =
                      hasAtts &&
                      (/^\[(sent|shared) (an )?(image|attachment|document|file)[^\]]*\]$/i.test(
                        rawText
                      ) ||
                        rawText === 'Sent an attachment');
                    return isPlaceholder ? null : rawText;
                  })()}
                </div>

                {Array.isArray(msg.options) && msg.options.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1 pr-1">
                    {msg.options.map((opt: string, oIdx: number) => (
                      <span
                        key={oIdx}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white text-slate-700 border border-slate-200 shadow-2xs"
                      >
                        {opt}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1.5 px-1 text-[10px] text-slate-400">
                  <span>
                    {isAdmin ? 'Human Consultant' : isOutbound ? advisorName : 'Author'}
                    {formatSafeChatTime(msg.timestamp) ? ` • ${formatSafeChatTime(msg.timestamp)}` : ''}
                  </span>
                  {isOutbound &&
                    (isPendingDelivery ? (
                      <span
                        className="font-bold text-amber-600 flex items-center gap-1 animate-pulse"
                        title={`Typing simulation active - delivers to visitor in ${remainingDeliverySec}s`}
                      >
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        <span>⏳ Typing / Sending ({remainingDeliverySec}s)...</span>
                      </span>
                    ) : (
                      <span
                        className={`font-semibold ${
                          isMsgSeen ? 'text-indigo-600 font-bold' : 'text-slate-400'
                        }`}
                        title={
                          isMsgSeen
                            ? `Seen by visitor ${formatSafeChatTime(effectiveSeenAt)}`
                            : 'Sent to visitor'
                        }
                      >
                        {isMsgSeen
                          ? `✓✓ Seen ${formatSafeChatTime(effectiveSeenAt)}`
                          : '✓ Sent'}
                      </span>
                    ))}
                </div>
              </div>
            );
          })
        )}

        {/* Visitor live typing indicator aligned LEFT with visitor messages */}
        {isVisitorTyping && (
          <div className="flex flex-col items-start space-y-1 animate-in fade-in">
            <div className="max-w-[85%] rounded-2xl px-4 py-2.5 bg-amber-50 text-amber-900 border border-amber-300 shadow-xs space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
                <span className="flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:0.15s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:0.3s]" />
                </span>
                <span>Visitor is typing live:</span>
              </div>
              {visitorTypingPreview ? (
                <p className="text-xs font-mono italic text-slate-900 break-words bg-white/90 p-2 rounded-lg border border-amber-200">
                  "{visitorTypingPreview}"
                </p>
              ) : (
                <span className="text-[11px] text-amber-700 italic">Drafting message...</span>
              )}
            </div>
          </div>
        )}

        {!isVisitorTyping &&
          chatDoc.agentEnabled !== false &&
          chatDoc.messages?.length > 0 &&
          chatDoc.messages[chatDoc.messages.length - 1]?.role === 'user' && (
            <div className="flex items-center justify-end gap-1.5 text-[11px] text-slate-500 italic px-1">
              <Loader2 className="w-3 h-3 animate-spin text-amber-600" />
              <span>
                {advisorName} is preparing a reply (click Stop / Take Over to intervene)...
              </span>
            </div>
          )}
      </div>

      {showJumpLatest && (
        <div className="px-4 py-1 bg-indigo-50 border-t border-indigo-200 flex justify-center">
          <button
            type="button"
            onClick={() => {
              const el = messagesScrollRef.current;
              if (el) {
                el.scrollTop = el.scrollHeight;
                isNearBottomRef.current = true;
                setShowJumpLatest(false);
              }
            }}
            className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
          >
            ↓ Jump to latest message
          </button>
        </div>
      )}
    </>
  );
}

