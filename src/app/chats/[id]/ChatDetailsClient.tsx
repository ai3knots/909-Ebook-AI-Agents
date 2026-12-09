'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import ConfirmModal from '@/components/ConfirmModal';
import { isChatOngoing } from '@/lib/chatStatus';
import { getChatAuthorDetails, isPlaceholderName } from '@/lib/authorName';
import {
  generateChatSummaryAction,
  deleteChatAction,
  getChatMessages,
  setChatAgentEnabled,
  sendAdminReply,
  syncSingleChatAuthorAction,
  toggleMessageReactionAction
} from '@/actions/chat.actions';
import { triggerManualCall } from '@/actions/lead.actions';

import ChatAiSummaryCard from './components/ChatAiSummaryCard';
import ChatAuthorProfileCard from './components/ChatAuthorProfileCard';
import ChatLiveTrackingCard from './components/ChatLiveTrackingCard';
import ChatTranscriptHeader from './components/ChatTranscriptHeader';
import ChatMessageList from './components/ChatMessageList';
import ChatReplyInput, { AttachmentItem } from './components/ChatReplyInput';

interface ChatDetailsClientProps {
  chat: any;
}

export default function ChatDetailsClient({ chat }: ChatDetailsClientProps) {
  const router = useRouter();

  // Polling and status state
  const [messages, setMessages] = useState<any[]>(Array.isArray(chat.messages) ? chat.messages : []);
  const [updatedAt, setUpdatedAt] = useState(chat.updatedAt || chat.createdAt);
  const [lastSeenAt, setLastSeenAt] = useState<string | null>(chat.lastSeenAt || null);
  const [agentEnabled, setAgentEnabled] = useState(chat.agentEnabled !== false);
  const [globalEmmaEnabled, setGlobalEmmaEnabled] = useState(true);
  const [isTogglingAgent, setIsTogglingAgent] = useState(false);
  const skipAgentPollUntil = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Summary & intelligence state
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [currentSummary, setCurrentSummary] = useState(chat.chatSummary || '');
  const [currentOutcome, setCurrentOutcome] = useState(chat.chatOutcome || 'Inquiry / Discussion');
  const [analysis, setAnalysis] = useState<any>(chat.rawWebhookPayload?.analysis || null);

  // Live visitor typing indicator & ghost preview
  const [isVisitorTyping, setIsVisitorTyping] = useState(false);
  const [visitorTypingPreview, setVisitorTypingPreview] = useState('');

  // Profile sync and calling state
  const [isSyncingProfile, setIsSyncingProfile] = useState(false);
  const [isCalling, setIsCalling] = useState(false);

  // UI state: copy transcript and delete modal
  const [copied, setCopied] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Messaging reply state
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Platform classification
  const platform: 'messenger' | 'instagram' | 'web' =
    chat.platform === 'messenger' ? 'messenger' : chat.platform === 'instagram' ? 'instagram' : 'web';
  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  // Author details extracted from analysis or linked lead
  const baseAuthor = getChatAuthorDetails(chat);
  const authorName =
    analysis?.authorName && !isPlaceholderName(analysis.authorName)
      ? analysis.authorName
      : baseAuthor.displayName;
  const profilePic: string | null =
    baseAuthor.profilePic ||
    chat.profilePic ||
    chat.leadId?.profilePic ||
    chat.rawWebhookPayload?.visitor?.profilePic ||
    chat.rawWebhookPayload?.profilePic ||
    null;
  const socialUsername = baseAuthor.username || chat.leadId?.socialUsername || null;

  const linkedLeadPhone =
    chat.leadId?.phoneNumber && chat.leadId.phoneNumber !== 'Pending' ? chat.leadId.phoneNumber : null;
  const authorPhone = analysis?.phone || linkedLeadPhone || null;
  const authorEmail = analysis?.email || chat.leadId?.email || null;
  const bookTopic = analysis?.bookTopic || chat.leadId?.bookTopic || null;
  const writingStage = analysis?.writingStage || chat.leadId?.writingStage || null;
  const services = Array.isArray(analysis?.servicesNeeded) ? analysis.servicesNeeded : [];
  const trackingMetadata = chat.rawWebhookPayload?.metadata || null;
  const [liveVisitorInfo, setLiveVisitorInfo] = useState<any>(chat.rawWebhookPayload?.visitor || null);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // Auto-generate AI summary if missing or placeholder
  useEffect(() => {
    const hasAnalysis = !!analysis?.summary;
    const isPlaceholder =
      !currentSummary ||
      currentSummary.startsWith('Author exploring publishing options') ||
      currentSummary.startsWith('Initial author inquiry');
    const hasMessages = Array.isArray(chat.messages) && chat.messages.length > 0;

    if ((!hasAnalysis || isPlaceholder) && hasMessages && !isSummarizing) {
      handleGenerateSummary(true);
    }
  }, []);

  // Live polling for messages & Emma status every 4s
  useEffect(() => {
    const poll = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const res = await getChatMessages(chat._id);
      if (res.success) {
        if (Array.isArray(res.messages)) {
          setMessages((prev) =>
            res.messages.length >= prev.length || prev.length === 0 ? res.messages : prev
          );
        }
        if (res.updatedAt) setUpdatedAt(res.updatedAt);
        if (res.lastSeenAt) setLastSeenAt(res.lastSeenAt);
        if ('visitorInfo' in res && res.visitorInfo) {
          setLiveVisitorInfo(res.visitorInfo);
        }
        if (Date.now() >= skipAgentPollUntil.current) {
          setAgentEnabled(res.agentEnabled);
        }
        if (typeof res.globalEmmaEnabled === 'boolean') {
          setGlobalEmmaEnabled(res.globalEmmaEnabled);
        }
      }
    };

    poll();
    const interval = setInterval(poll, 4000);
    const onVisibility = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [chat._id]);

  // Real-time SSE listener for live ghost typing, live messages, and seen status
  useEffect(() => {
    if (!chat.senderPsid) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/new-live-chat/stream');
      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.sessionId !== chat.senderPsid) return;
          if (payload.type === 'VISITOR_TYPING') {
            if (payload.isTyping === false) {
              setIsVisitorTyping(false);
              setVisitorTypingPreview('');
            } else {
              setIsVisitorTyping(true);
              setVisitorTypingPreview(payload.previewText || '');
            }
          } else if (payload.type === 'CHAT_MESSAGE_ADDED') {
            if (Array.isArray(payload.chat?.messages)) {
              setMessages((prev) =>
                payload.chat.messages.length >= prev.length || prev.length === 0
                  ? payload.chat.messages
                  : prev
              );
            }
            if (payload.chat?.rawWebhookPayload?.visitor) {
              setLiveVisitorInfo(payload.chat.rawWebhookPayload.visitor);
            }
            setIsVisitorTyping(false);
            setVisitorTypingPreview('');
          } else if (payload.type === 'CHAT_SEEN') {
            if (Array.isArray(payload.messages)) {
              setMessages((prev) =>
                payload.messages.length >= prev.length || prev.length === 0
                  ? payload.messages
                  : prev
              );
            }
            if (payload.seenAt) {
              setLastSeenAt(payload.seenAt);
            }
          } else if (
            payload.type === 'WIDGET_STATE_CHANGED' ||
            payload.type === 'VISITOR_STAY_UPDATE' ||
            payload.type === 'VISITOR_EXIT' ||
            payload.type === 'VISITOR_ARRIVED' ||
            payload.type === 'VISITOR_REVISIT'
          ) {
            setLiveVisitorInfo((prev: any) => ({
              ...(prev || {}),
              ...(payload.chat?.rawWebhookPayload?.visitor || {}),
              ...(payload.widgetState ? { widgetState: payload.widgetState } : {}),
              ...(payload.timestamp ? { lastHeartbeatAt: payload.timestamp, widgetStateUpdatedAt: payload.timestamp } : {}),
              ...(payload.onlineStatus ? { onlineStatus: payload.onlineStatus } : {}),
              ...(payload.exitReason ? { exitReason: payload.exitReason } : {}),
              ...(typeof payload.staySeconds === 'number' ? { stayDurationSeconds: payload.staySeconds } : {}),
              ...(payload.pageUrl ? { pageUrl: payload.pageUrl } : {}),
            }));
          }
        } catch { }
      };
    } catch { }

    // Send mark_seen beacon as admin
    try {
      fetch('/api/new-live-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'mark_seen',
          sessionId: chat.senderPsid,
          role: 'admin',
        }),
      }).catch(() => { });
    } catch { }

    return () => {
      if (es) es.close();
    };
  }, [chat.senderPsid]);

  // Smooth scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Handlers
  const handleSyncSingleProfile = async () => {
    setIsSyncingProfile(true);
    try {
      const res = await syncSingleChatAuthorAction(chat._id);
      if (res.success && res.chat) {
        toast.success(`Profile updated for "${res.resolvedName}"!`);
        router.refresh();
      } else {
        toast.error((!res.success ? res.error : undefined) || 'Could not sync profile');
      }
    } catch (e: any) {
      toast.error(e.message || 'Sync failed');
    } finally {
      setIsSyncingProfile(false);
    }
  };

  const handleGenerateSummary = async (isAuto = false) => {
    try {
      setIsSummarizing(true);
      const res = await generateChatSummaryAction(chat._id);
      if (res.success) {
        setCurrentSummary(res.summary);
        setCurrentOutcome(res.outcome);
        setAnalysis(res.analysis);
        if (!isAuto) {
          toast.success('AI Summary refreshed successfully!');
          router.refresh();
        }
      } else if (!isAuto) {
        toast.error(res.error || 'Failed to generate summary');
      }
    } catch (e: any) {
      if (!isAuto) {
        toast.error(e.message || 'An error occurred');
      }
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleCopyTranscript = () => {
    if (!messages || messages.length === 0) return;
    const text = messages
      .map(
        (m: any) =>
          `[${new Date(m.timestamp || chat.createdAt).toLocaleTimeString('en-US', {
            timeZone: 'America/New_York',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          })} EST] ${m.role === 'user' ? 'Customer' : m.role === 'admin' ? 'CRM Admin' : 'AI Advisor (MPH)'
          }: ${m.content}`
      )
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success('Full transcript copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggleAgent = async () => {
    try {
      setIsTogglingAgent(true);
      const next = !agentEnabled;
      setAgentEnabled(next);
      skipAgentPollUntil.current = Date.now() + 4000;
      const res = await setChatAgentEnabled(chat._id, next);
      if (!res.success) {
        setAgentEnabled(!next);
        throw new Error(res.error || 'Failed to update AI advisor status');
      }
      setAgentEnabled(res.agentEnabled ?? next);
      toast.success(
        next
          ? `AI auto-reply resumed on ${isInstagram ? 'Instagram' : isMessenger ? 'Messenger' : 'Live Chat'}.`
          : `AI auto-reply paused on ${isInstagram ? 'Instagram' : isMessenger ? 'Messenger' : 'Live Chat'}. You can reply live from CRM.`
      );
    } catch (e: any) {
      toast.error(e.message || 'Failed to update AI advisor status');
    } finally {
      setIsTogglingAgent(false);
    }
  };

  const handleSendAdminReply = async (
    overrideText?: string,
    attachmentsToSend: AttachmentItem[] = []
  ) => {
    const text = overrideText !== undefined ? overrideText : draft.trim();
    const hasAttachments = attachmentsToSend.length > 0;
    if ((!text && !hasAttachments) || isSending) return;

    const optimistic = {
      role: 'admin',
      content: text || (hasAttachments ? 'Sent an attachment' : ''),
      attachments: attachmentsToSend,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimistic]);
    if (overrideText === undefined) setDraft('');
    setIsSending(true);

    try {
      const res = await sendAdminReply(chat._id, text, attachmentsToSend);
      if (!res.success) {
        setMessages((prev) => prev.filter((m) => m !== optimistic));
        if (overrideText === undefined) setDraft(text);
        throw new Error(res.error || 'Failed to send');
      }
      toast.success(
        isInstagram
          ? 'Message delivered to Instagram Direct!'
          : isMessenger
            ? 'Message delivered to Facebook Messenger!'
            : 'Live message delivered to website visitor!'
      );
    } catch (e: any) {
      toast.error(e.message || 'Failed to send reply');
    } finally {
      setIsSending(false);
    }
  };

  const handleToggleReaction = async (messageIndex: number, mid: string | undefined, emoji: string) => {
    // 1. Optimistic local UI update
    setMessages((prev) => {
      const copy = [...prev];
      const target = { ...copy[messageIndex] };
      if (!target) return prev;

      const reactions = Array.isArray(target.reactions) ? [...target.reactions] : [];
      const existingIdx = reactions.findIndex((r) => r.by === 'admin' && r.emoji === emoji);

      if (existingIdx >= 0) {
        reactions.splice(existingIdx, 1);
      } else {
        const priorAdminIdx = reactions.findIndex((r) => r.by === 'admin');
        if (priorAdminIdx >= 0) reactions.splice(priorAdminIdx, 1);
        reactions.push({ emoji, by: 'admin', timestamp: new Date().toISOString() });
      }

      target.reactions = reactions;
      copy[messageIndex] = target;
      return copy;
    });

    // 2. Persist to MongoDB & dispatch to Meta
    try {
      await toggleMessageReactionAction({
        chatId: chat._id,
        mid,
        messageIndex,
        emoji,
      });
    } catch (err: any) {
      console.error('Failed to save reaction:', err);
    }
  };

  const handleTriggerVoiceCall = async (leadId: string) => {
    try {
      setIsCalling(true);
      const res = await triggerManualCall(leadId);
      if (res && !res.success) {
        throw new Error(res.error || 'Failed to trigger call');
      }
      toast.success('Voice call initiated! ElevenLabs agent is dialing the author.');
      router.refresh();
    } catch (e: any) {
      toast.error(e.message || 'Failed to trigger call');
    } finally {
      setIsCalling(false);
    }
  };

  const handleConfirmDelete = async () => {
    try {
      setIsDeleting(true);
      const res = await deleteChatAction(chat._id);
      if (res.success) {
        toast.success('Chat log deleted');
        router.push('/chats');
      } else {
        toast.error(res.error || 'Failed to delete chat log');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete chat log');
    } finally {
      setIsDeleting(false);
      setShowDeleteModal(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

        {/* Left Column (5 Cols): AI Summary & Author Intelligence */}
        <div className="lg:col-span-5 space-y-6">
          {/* AI Executive Summary Card */}
          <ChatAiSummaryCard
            summary={currentSummary}
            outcome={currentOutcome}
            isSummarizing={isSummarizing}
            onRefreshSummary={() => handleGenerateSummary(false)}
          />

          {/* Author Identity & Project Specifications Card */}
          <ChatAuthorProfileCard
            authorName={authorName}
            profilePic={profilePic}
            socialUsername={socialUsername}
            platform={platform}
            senderPsid={chat.senderPsid}
            authorPhone={authorPhone}
            authorEmail={authorEmail}
            bookTopic={bookTopic}
            writingStage={writingStage}
            services={services}
            recommendedAction={analysis?.recommendedAction}
            isSyncingProfile={isSyncingProfile}
            onSyncProfile={handleSyncSingleProfile}
            leadId={chat.leadId}
            isCalling={isCalling}
            onTriggerVoiceCall={handleTriggerVoiceCall}
            lastSeenAt={lastSeenAt}
          />

          {/* Live Application & Traffic Tracking Card */}
          <ChatLiveTrackingCard
            trackingMetadata={trackingMetadata}
            visitorInfo={liveVisitorInfo}
            chat={{
              ...chat,
              platform,
              rawWebhookPayload: {
                ...(chat.rawWebhookPayload || {}),
                visitor: liveVisitorInfo || undefined,
              },
            }}
            now={now}
          />

          {/* Delete Chat Record Action */}
          <div className="flex justify-end">
            <button
              onClick={() => setShowDeleteModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-xs font-bold transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Chat Record
            </button>
          </div>

          <ConfirmModal
            isOpen={showDeleteModal}
            onClose={() => setShowDeleteModal(false)}
            onConfirm={handleConfirmDelete}
            title="Delete Chat Log?"
            message="Are you sure you want to permanently delete this chat log and all associated messages? This action cannot be undone."
            confirmText="Delete Log"
            cancelText="Cancel"
            variant="danger"
            isLoading={isDeleting}
          />
        </div>

        {/* Right Column (7 Cols): Native Messenger / Instagram / Web Transcript Feed */}
        <div className="lg:col-span-7 space-y-4">
          <div
            className={`rounded-2xl shadow-sm border overflow-hidden flex flex-col min-h-[640px] transition-colors ${isMessenger
              ? 'bg-white border-[#0084FF]/25 shadow-blue-500/5'
              : isInstagram
                ? 'bg-white border-pink-200/60 shadow-purple-500/5'
                : 'bg-white border-slate-200/80'
              }`}
          >
            {/* Header: Platform Branding, Emma Status & Controls */}
            <ChatTranscriptHeader
              platform={platform}
              chat={{
                ...chat,
                platform,
                rawWebhookPayload: {
                  ...(chat.rawWebhookPayload || {}),
                  visitor: liveVisitorInfo || undefined,
                },
              }}
              now={now}
              messageCount={messages.length}
              isOngoing={isChatOngoing(updatedAt)}
              agentEnabled={agentEnabled}
              globalEmmaEnabled={globalEmmaEnabled}
              isTogglingAgent={isTogglingAgent}
              onToggleAgent={handleToggleAgent}
              onCopyTranscript={handleCopyTranscript}
              copied={copied}
              lastSeenAt={lastSeenAt}
            />

            {/* Scrollable Message Feed */}
            <ChatMessageList
              messages={messages}
              authorName={authorName}
              profilePic={profilePic}
              platform={platform}
              lastSeenAt={lastSeenAt}
              messagesEndRef={messagesEndRef}
              onToggleReaction={handleToggleReaction}
            />

            {/* Real-time Visitor Ghost Typing Box */}
            {isVisitorTyping && (
              <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-200 animate-in fade-in">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 mb-1">
                  <span className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce [animation-delay:0.3s]" />
                  </span>
                  <span>Visitor is typing live:</span>
                </div>
                {visitorTypingPreview ? (
                  <p className="text-xs font-mono italic text-slate-900 bg-white/90 p-2 rounded-lg border border-amber-200 break-words">
                    "{visitorTypingPreview}"
                  </p>
                ) : (
                  <span className="text-xs text-amber-700 italic">Drafting message...</span>
                )}
              </div>
            )}

            {/* Reply Input Bar with Attachments & Emojis */}
            <ChatReplyInput
              draft={draft}
              setDraft={setDraft}
              onSend={handleSendAdminReply}
              isSending={isSending}
              platform={platform}
              hasSenderPsid={Boolean(chat.senderPsid)}
            />
          </div>
        </div>

      </div>
    </div>
  );
}
