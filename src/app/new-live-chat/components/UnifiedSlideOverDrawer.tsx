'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  FileText,
  MessageCircle,
  PhoneOutgoing,
  Sliders,
  X,
} from 'lucide-react';
import { NewLiveChatRuntimeConfig } from '@/actions/newLiveChatHub.actions';
import { formatCallbackDisplay } from '@/lib/callScheduleHelper';
import { DrawerViewType, ResolvedDrawerData, isRealPhone } from './types';
import DrawerCallLogsSection from './drawer/DrawerCallLogsSection';
import DrawerSessionMetadataCard from './drawer/DrawerSessionMetadataCard';
import DrawerCompactSessionBar from './drawer/DrawerCompactSessionBar';
import DrawerChatTranscript from './drawer/DrawerChatTranscript';
import DrawerReplyComposer, { DrawerReplyAttachment } from './drawer/DrawerReplyComposer';

interface UnifiedSlideOverDrawerProps {
  resolvedDrawer: ResolvedDrawerData | null;
  drawerView: DrawerViewType;
  setDrawerView: (v: DrawerViewType) => void;
  onClose: () => void;
  runtimeConfig: NewLiveChatRuntimeConfig;
  togglingChatId: string | null;
  onToggleAgent: (chatId: string, currentEnabled: boolean) => void;
  replyDraft: Record<string, string>;
  setReplyDraft: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  sendingReplyId: string | null;
  onSendAdminReply: (chatId: string, attachments?: DrawerReplyAttachment[]) => void;
  onReviewDial: (leadId: string) => void;
  isDialing: string | null;
  onDialNow: (lead: any) => void;
  /** False for brands without AI calls: no dial buttons. */
  callTools?: boolean;
  isVisitorTyping?: boolean;
  visitorTypingPreview?: string;
  onRemoteOpenWidget?: (sessionId: string) => void;
  openingWidgetSessionId?: string | null;
}

export default function UnifiedSlideOverDrawer({
  resolvedDrawer,
  drawerView,
  setDrawerView,
  onClose,
  runtimeConfig,
  togglingChatId,
  onToggleAgent,
  replyDraft,
  setReplyDraft,
  sendingReplyId,
  onSendAdminReply,
  onReviewDial,
  isDialing,
  onDialNow,
  callTools = true,
  isVisitorTyping = false,
  visitorTypingPreview = '',
  onRemoteOpenWidget,
  openingWidgetSessionId = null,
}: UnifiedSlideOverDrawerProps) {
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const totalMsgCount =
    resolvedDrawer?.chats?.reduce((acc, c) => acc + (c.messages?.length || 0), 0) || 0;

  const chatsList = resolvedDrawer?.chats || [];
  const activeChatDoc =
    chatsList.find((c: any) => c._id === selectedChatId) ||
    resolvedDrawer?.primaryChat ||
    chatsList.find((c: any) => (c.messages?.length || 0) > 0) ||
    chatsList[0] ||
    null;

  const prevPrimaryChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    const nextPrimaryId = resolvedDrawer?.primaryChat?._id || null;
    const primaryChanged = prevPrimaryChatIdRef.current !== nextPrimaryId;
    prevPrimaryChatIdRef.current = nextPrimaryId;

    setSelectedChatId((prevSelected) => {
      if (!primaryChanged && prevSelected && chatsList.some((c: any) => c._id === prevSelected)) {
        return prevSelected;
      }
      return (
        nextPrimaryId ||
        resolvedDrawer?.chats?.find((c: any) => (c.messages?.length || 0) > 0)?._id ||
        resolvedDrawer?.chats?.[0]?._id ||
        null
      );
    });
  }, [resolvedDrawer?.leadId, resolvedDrawer?.primaryChat?._id]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el || !resolvedDrawer) return;
    if (isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowJumpLatest(false);
    } else if (totalMsgCount > 0) {
      setShowJumpLatest(true);
    }
  }, [activeChatDoc?._id, totalMsgCount, isVisitorTyping, resolvedDrawer]);

  if (!resolvedDrawer) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-slate-950/45 backdrop-blur-xs flex justify-end animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 text-white font-black text-sm flex items-center justify-center shrink-0">
              {(resolvedDrawer.displayName[0] || 'A').toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold truncate">{resolvedDrawer.displayName}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">
                  Live Chat Hub
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>LIVE SYNC</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                {isRealPhone(resolvedDrawer.lead?.phoneNumber)
                  ? resolvedDrawer.lead.phoneNumber
                  : 'No phone yet'}{' '}
                {resolvedDrawer.lead?.email ? `• ${resolvedDrawer.lead.email}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {resolvedDrawer.leadId && (
              <Link
                href={`/leads/${resolvedDrawer.leadId}`}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
              >
                <span>Lead Page</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lead Manuscript Summary Strip */}
        <div className="px-5 py-3 bg-amber-50/50 border-b border-amber-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Phone</span>
            <span className="font-mono font-bold text-slate-800">
              {isRealPhone(resolvedDrawer.lead?.phoneNumber)
                ? resolvedDrawer.lead.phoneNumber
                : 'Not captured'}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Book Topic</span>
            <span className="font-semibold text-slate-800 truncate block">
              {resolvedDrawer.lead?.bookTopic || 'In discussion'}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Stage</span>
            <span className="font-semibold text-slate-800 capitalize block">
              {resolvedDrawer.lead?.writingStage ||
                resolvedDrawer.primaryChat?.conversationStage ||
                'Discovery'}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Callback</span>
            {(() => {
              const cbDisplay = resolvedDrawer.lead?.preferredCallbackTime
                ? formatCallbackDisplay(resolvedDrawer.lead)
                : null;
              if (!cbDisplay) {
                return (
                  <span className="font-semibold text-purple-700 truncate block">
                    None scheduled
                  </span>
                );
              }
              return (
                <div>
                  <span
                    className="font-semibold text-purple-700 truncate block"
                    title={cbDisplay.combinedText}
                  >
                    {cbDisplay.estText}
                  </span>
                  {cbDisplay.clientText && (
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded inline-block mt-0.5">
                      {cbDisplay.clientText}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Inner Switcher: Chat (Default) | Visitor Info | Calls */}
        <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex bg-slate-100 p-1 rounded-xl gap-1">
            <button
              onClick={() => setDrawerView('chat')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                drawerView === 'chat'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chat ({totalMsgCount})
            </button>
            <button
              onClick={() => setDrawerView('visitor_info')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                drawerView === 'visitor_info'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Visitor Info ({chatsList.length})
            </button>
            <button
              onClick={() => setDrawerView('calls')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                drawerView === 'calls'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Calls ({resolvedDrawer.calls.length})
            </button>
          </div>
          {drawerView === 'combined' && (
            <button
              onClick={() => setDrawerView('chat')}
              className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
            >
              Switch to Clean Chat View
            </button>
          )}
        </div>

        {/* Unified Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-slate-50/50">
          {(drawerView === 'combined' || drawerView === 'calls') && (
            <DrawerCallLogsSection calls={resolvedDrawer.calls} />
          )}

          {drawerView === 'visitor_info' && (
            <div className="space-y-4">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-indigo-500" />
                <span>
                  Visiting Telemetry, Location & Follow-Up ({chatsList.length} session
                  {chatsList.length === 1 ? '' : 's'})
                </span>
              </h4>
              {chatsList.length === 0 ? (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-400">
                  No visitor telemetry sessions recorded yet for this lead.
                </div>
              ) : (
                chatsList.map((chatDoc: any) => (
                  <div
                    key={chatDoc._id}
                    className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden"
                  >
                    <DrawerSessionMetadataCard
                      chatDoc={chatDoc}
                      lead={resolvedDrawer.lead}
                      runtimeConfig={runtimeConfig}
                      togglingChatId={togglingChatId}
                      onToggleAgent={onToggleAgent}
                      onRemoteOpenWidget={onRemoteOpenWidget}
                      openingWidgetSessionId={openingWidgetSessionId}
                    />
                  </div>
                ))
              )}
            </div>
          )}

          {(drawerView === 'chat' || drawerView === 'combined') && (
            <div className="space-y-3">
              {drawerView === 'chat' && chatsList.length > 1 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mr-1">
                    Sessions:
                  </span>
                  {chatsList.map((c: any, idx: number) => {
                    const msgLen = c.messages?.length || 0;
                    const isActive = activeChatDoc?._id === c._id;
                    return (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => setSelectedChatId(c._id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        #{idx + 1} ({msgLen} msg{msgLen === 1 ? '' : 's'})
                      </button>
                    );
                  })}
                </div>
              )}

              {chatsList.length === 0 ? (
                <div className="p-4 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-400">
                  {resolvedDrawer.lead?.context ? (
                    <div className="space-y-1.5">
                      <div className="font-bold text-slate-700 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-amber-500" />
                        <span>Stored Lead Conversation Context:</span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-slate-600 leading-relaxed">
                        {resolvedDrawer.lead.context}
                      </pre>
                    </div>
                  ) : (
                    'No chat messages stored for this record.'
                  )}
                </div>
              ) : drawerView === 'chat' && activeChatDoc ? (
                <div
                  key={activeChatDoc._id}
                  className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden"
                >
                  <DrawerCompactSessionBar
                    chatDoc={activeChatDoc}
                    runtimeConfig={runtimeConfig}
                    togglingChatId={togglingChatId}
                    onToggleAgent={onToggleAgent}
                    onRemoteOpenWidget={onRemoteOpenWidget}
                    openingWidgetSessionId={openingWidgetSessionId}
                    onShowVisitorInfo={() => setDrawerView('visitor_info')}
                  />
                  <DrawerChatTranscript
                    chatDoc={activeChatDoc}
                    runtimeConfig={runtimeConfig}
                    isVisitorTyping={isVisitorTyping}
                    visitorTypingPreview={visitorTypingPreview}
                    messagesScrollRef={messagesScrollRef}
                    isNearBottomRef={isNearBottomRef}
                    showJumpLatest={showJumpLatest}
                    setShowJumpLatest={setShowJumpLatest}
                    onCancelPendingAiReply={() => onToggleAgent(activeChatDoc._id, true)}
                  />
                  <DrawerReplyComposer
                    chatId={activeChatDoc._id}
                    replyDraft={replyDraft}
                    setReplyDraft={setReplyDraft}
                    sendingReplyId={sendingReplyId}
                    onSendAdminReply={onSendAdminReply}
                  />
                </div>
              ) : (
                chatsList.map((chatDoc: any) => (
                  <div
                    key={chatDoc._id}
                    className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden"
                  >
                    <DrawerSessionMetadataCard
                      chatDoc={chatDoc}
                      lead={resolvedDrawer.lead}
                      runtimeConfig={runtimeConfig}
                      togglingChatId={togglingChatId}
                      onToggleAgent={onToggleAgent}
                      onRemoteOpenWidget={onRemoteOpenWidget}
                      openingWidgetSessionId={openingWidgetSessionId}
                    />
                    <DrawerChatTranscript
                      chatDoc={chatDoc}
                      runtimeConfig={runtimeConfig}
                      isVisitorTyping={isVisitorTyping}
                      visitorTypingPreview={visitorTypingPreview}
                      messagesScrollRef={messagesScrollRef}
                      isNearBottomRef={isNearBottomRef}
                      showJumpLatest={showJumpLatest}
                      setShowJumpLatest={setShowJumpLatest}
                      onCancelPendingAiReply={() => onToggleAgent(chatDoc._id, true)}
                    />
                    <DrawerReplyComposer
                      chatId={chatDoc._id}
                      replyDraft={replyDraft}
                      setReplyDraft={setReplyDraft}
                      sendingReplyId={sendingReplyId}
                      onSendAdminReply={onSendAdminReply}
                    />
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Drawer Action Footer */}
        {callTools && resolvedDrawer.lead && isRealPhone(resolvedDrawer.lead.phoneNumber) && (
          <div className="p-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => onReviewDial(resolvedDrawer.leadId!)}
              className="flex-1 py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              <span>Review Context & Dial</span>
            </button>
            <button
              onClick={() => onDialNow(resolvedDrawer.lead)}
              disabled={isDialing === resolvedDrawer.leadId}
              className="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
            >
              <PhoneOutgoing className="w-3.5 h-3.5" />
              <span>
                {isDialing === resolvedDrawer.leadId
                  ? 'Dialing...'
                  : `Instant Call (${resolvedDrawer.lead.phoneNumber})`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
