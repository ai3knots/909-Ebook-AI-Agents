'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Mail,
  Send,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  Phone,
  User,
  Check,
  Save,
} from 'lucide-react';
import {
  generateFollowUpEmailDraftAction,
  updateFollowUpEmailDraftAction,
  sendFollowUpEmailAction,
  dismissFollowUpEmailAction,
  getFollowUpMailDefaultsAction,
} from '@/actions/followUpEmail.actions';

function sanitizeDraftBody(rawBody?: string): string {
  return (rawBody || '').trim();
}

interface FollowUpEmailCardProps {
  chat: any;
  lead?: any;
  onRefreshParent?: () => void;
}

export default function FollowUpEmailCard({
  chat,
  lead,
  onRefreshParent,
}: FollowUpEmailCardProps) {
  const chatId = chat?._id?.toString() || chat?.id?.toString();

  // Extract author email from draft, chat metadata, or lead
  const initialEmail =
    chat?.followUpEmailDraft?.recipientEmail ||
    lead?.email ||
    chat?.rawWebhookPayload?.visitor?.email ||
    '';

  const initialDraft = chat?.followUpEmailDraft;

  const [advisorName, setAdvisorName] = useState<string>(initialDraft?.advisorName || 'Michael');
  const [senderEmail, setSenderEmail] = useState<string>(initialDraft?.advisorEmail || '');
  const [advisorPhone, setAdvisorPhone] = useState<string>(initialDraft?.advisorPhone || '');
  const [ccEmail, setCcEmail] = useState<string>(initialDraft?.ccEmail || '');
  const [toEmail, setToEmail] = useState<string>(initialEmail);
  const [subject, setSubject] = useState<string>(initialDraft?.subject || '');
  const [body, setBody] = useState<string>(sanitizeDraftBody(initialDraft?.body));
  const [status, setStatus] = useState<string>(initialDraft?.status || 'none');
  const [sentAt, setSentAt] = useState<Date | null>(
    initialDraft?.sentAt ? new Date(initialDraft.sentAt) : null
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [hasUnsavedEdits, setHasUnsavedEdits] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const hasUnsavedEditsRef = useRef(false);
  const lastChatIdRef = useRef<string | undefined>(chatId);
  const lastDraftSigRef = useRef<string>('');

  const markDirty = () => {
    hasUnsavedEditsRef.current = true;
    setHasUnsavedEdits(true);
  };

  const clearDirty = () => {
    hasUnsavedEditsRef.current = false;
    setHasUnsavedEdits(false);
  };

  // Load live advisor name, phone, sender email, and CC email from Database (AppSetting -> .env fallback)
  useEffect(() => {
    let active = true;
    getFollowUpMailDefaultsAction()
      .then((defaults) => {
        if (!active || !defaults) return;
        if (defaults.advisorName) setAdvisorName(defaults.advisorName);
        if (defaults.advisorPhone) setAdvisorPhone(defaults.advisorPhone);
        if (!hasUnsavedEditsRef.current) {
          if (defaults.advisorEmail) setSenderEmail((prev) => prev || defaults.advisorEmail);
          if (defaults.ccEmail) setCcEmail((prev) => prev || defaults.ccEmail);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Sync state if chat session switches or server draft changes — NEVER overwrite while user has unsaved edits!
  useEffect(() => {
    const switchedChat = lastChatIdRef.current !== chatId;
    if (switchedChat) {
      lastChatIdRef.current = chatId;
      clearDirty();
      lastDraftSigRef.current = '';
    }

    const draft = chat?.followUpEmailDraft;
    const nextSig = draft
      ? [
          draft.status || 'none',
          draft.generatedAt || '',
          draft.sentAt || '',
          draft.recipientEmail || '',
          draft.subject || '',
          draft.body || '',
          draft.advisorEmail || '',
          draft.ccEmail || '',
        ].join('::')
      : `no-draft::${lead?.email || chat?.rawWebhookPayload?.visitor?.email || ''}`;

    // Skip resetting local inputs during 2.5s polling if draft didn't change or user is actively editing
    if (!switchedChat && (hasUnsavedEditsRef.current || nextSig === lastDraftSigRef.current)) {
      return;
    }

    lastDraftSigRef.current = nextSig;

    if (draft) {
      setStatus(draft.status || 'none');
      if (draft.advisorName) setAdvisorName(draft.advisorName);
      if (draft.advisorEmail) setSenderEmail(draft.advisorEmail);
      if (draft.advisorPhone) setAdvisorPhone(draft.advisorPhone);
      if (draft.ccEmail) setCcEmail(draft.ccEmail);
      if (draft.recipientEmail) setToEmail(draft.recipientEmail);
      if (draft.subject) setSubject(draft.subject);
      if (draft.body) setBody(sanitizeDraftBody(draft.body));
      if (draft.sentAt) setSentAt(new Date(draft.sentAt));
    } else if (lead?.email || chat?.rawWebhookPayload?.visitor?.email) {
      setToEmail(lead?.email || chat?.rawWebhookPayload?.visitor?.email || '');
    }
  }, [chatId, chat, lead]);

  // Do not show if dismissed
  if (status === 'dismissed') {
    return null;
  }

  // If no email exists anywhere, don't show the follow-up block
  if (!toEmail && (!chat?.messages || chat.messages.length === 0)) {
    return null;
  }

  // Handle Generate / Regenerate
  const handleGenerateDraft = async (force = false) => {
    if (!chatId) return;
    setIsGenerating(true);
    setErrorMessage(null);
    try {
      const res = await generateFollowUpEmailDraftAction(chatId, force);
      if (res.success && 'draft' in res && res.draft) {
        const draft = res.draft;
        setStatus('draft_ready');
        if (draft.advisorName) setAdvisorName(draft.advisorName);
        if (draft.advisorEmail) setSenderEmail(draft.advisorEmail);
        if (draft.advisorPhone) setAdvisorPhone(draft.advisorPhone);
        if (draft.ccEmail) setCcEmail(draft.ccEmail);
        if (draft.recipientEmail) setToEmail(draft.recipientEmail);
        setSubject(draft.subject || '');
        setBody(sanitizeDraftBody(draft.body));
        clearDirty();
        setSuccessNotice(force ? '✨ Draft regenerated with AI!' : '✨ Draft generated with AI!');
        setTimeout(() => setSuccessNotice(null), 4000);
        if (onRefreshParent) onRefreshParent();
      } else {
        setErrorMessage(res.error || 'Failed to generate draft.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error occurred while generating draft.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Save inline draft edits explicitly to MongoDB
  const handleSaveDraft = async () => {
    if (!chatId) return;
    if (!subject.trim() || !body.trim()) {
      setErrorMessage('Subject and Message body cannot be empty.');
      return;
    }

    setIsSavingDraft(true);
    setErrorMessage(null);
    try {
      const res = await updateFollowUpEmailDraftAction({
        chatId,
        recipientEmail: toEmail.trim(),
        advisorEmail: senderEmail.trim(),
        ccEmail: ccEmail.trim(),
        subject: subject.trim(),
        body: sanitizeDraftBody(body),
      });

      if (res.success) {
        clearDirty();
        setSuccessNotice('💾 Draft changes saved!');
        setTimeout(() => setSuccessNotice(null), 3500);
        if (onRefreshParent) onRefreshParent();
      } else {
        setErrorMessage(res.error || 'Failed to save draft.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error saving draft.');
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Handle Send with Human Approval
  const handleSendEmail = async () => {
    if (!chatId || !toEmail || !toEmail.includes('@')) {
      setErrorMessage('Please provide a valid recipient email address.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setErrorMessage('Subject and Message body cannot be empty.');
      return;
    }

    setIsSending(true);
    setErrorMessage(null);
    try {
      const res = await sendFollowUpEmailAction({
        chatId,
        to: toEmail.trim(),
        recipientName: chat?.followUpEmailDraft?.recipientName || lead?.firstName || 'Author',
        subject: subject.trim(),
        body: sanitizeDraftBody(body),
        advisorPhone,
        advisorEmail: senderEmail,
        cc: ccEmail,
      });

      if (res.success) {
        clearDirty();
        setStatus('sent');
        if (res.advisorEmail) setSenderEmail(res.advisorEmail);
        if (res.ccEmail) setCcEmail(res.ccEmail);
        setSentAt(res.sentAt ? new Date(res.sentAt) : new Date());
        setSuccessNotice(`🎉 Email sent successfully from ${res.advisorEmail || senderEmail}!`);
        if (onRefreshParent) onRefreshParent();
      } else {
        setErrorMessage(res.error || 'Failed to send email.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Error delivering email.');
    } finally {
      setIsSending(false);
    }
  };

  // Handle Dismiss
  const handleDismiss = async () => {
    if (!chatId) return;
    setStatus('dismissed');
    try {
      await dismissFollowUpEmailAction(chatId);
      if (onRefreshParent) onRefreshParent();
    } catch {}
  };

  // 1. STATE: Already Sent Banner
  if (status === 'sent') {
    return (
      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/90 shadow-xs flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-extrabold text-emerald-950 truncate">
              Follow-Up Email Sent to <span className="font-mono underline">{toEmail}</span>
            </p>
            <p className="text-[11px] text-emerald-800 truncate">
              From: <span className="font-mono font-semibold">{senderEmail}</span> • CC:{' '}
              <span className="font-mono">{ccEmail}</span>
            </p>
            <p className="text-[11px] text-emerald-700">
              {sentAt ? `Sent on ${sentAt.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}` : 'Delivered'}{' '}
              • Consultant: {advisorName} <span className="font-semibold">{advisorPhone}</span>
            </p>
          </div>
        </div>
        <button
          onClick={() => handleGenerateDraft(true)}
          disabled={isGenerating}
          className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold shrink-0 cursor-pointer"
        >
          {isGenerating ? 'Drafting...' : 'Send Another Email'}
        </button>
      </div>
    );
  }

  // 2. STATE: Email Detected, but Draft Not Generated Yet
  if (status === 'none' || !body) {
    return (
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-extrabold text-slate-900 truncate">
              Author Email Available: <span className="font-mono text-amber-900 font-bold">{toEmail || 'From chat'}</span>
            </p>
            <p className="text-[11px] text-slate-600">
              Draft personalized follow-up from <span className="font-mono font-semibold text-slate-800">{senderEmail}</span> with {advisorName}&apos;s phone <span className="font-semibold">{advisorPhone}</span>.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => handleGenerateDraft(false)}
            disabled={isGenerating}
            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>AI Drafting...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                <span>Generate Follow-Up Draft</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // 3. STATE: Draft Ready for Human Approval / Editing / Sending
  return (
    <div className="rounded-2xl border border-indigo-200 bg-white shadow-xs overflow-hidden text-xs">
      {/* Header Strip */}
      <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1 rounded-lg bg-indigo-500/30 text-indigo-300">
            <Mail className="w-3.5 h-3.5" />
          </div>
          <h5 className="font-extrabold text-xs tracking-tight truncate">
            Follow-Up Email Draft — <span className="text-amber-400 font-bold">Human Approval Required</span>
          </h5>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
            {advisorName} Senior Consultant
          </span>
          <button
            onClick={handleDismiss}
            title="Dismiss draft"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Consultant Direct Info Banner (Shows Active Sending Email & CC) */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1 font-semibold text-slate-800">
            <User className="w-3 h-3 text-indigo-600" /> {advisorName} (Senior Consultant)
          </span>
          <span className="flex items-center gap-1 font-semibold text-slate-800">
            <Phone className="w-3 h-3 text-emerald-600" /> {advisorPhone}
          </span>
          <span className="flex items-center gap-1 font-mono font-semibold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200/80">
            <Mail className="w-3 h-3 text-indigo-600" /> {senderEmail}
          </span>
        </div>
        <div className="text-[10px] text-slate-500 font-mono">
          CC: {ccEmail}
        </div>
      </div>

      {/* Editor Body */}
      <div className="p-4 space-y-3">
        {errorMessage && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}
        {successNotice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{successNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              From (Sending Email)
            </label>
            <input
              type="email"
              value={senderEmail}
              onChange={(e) => {
                markDirty();
                setSenderEmail(e.target.value);
              }}
              className="w-full bg-indigo-50/70 border border-indigo-200/80 rounded-xl px-3 py-1.5 text-xs font-mono font-semibold text-indigo-950 focus:outline-none focus:border-indigo-500 focus:bg-white"
              title="Configured from Database (AppSetting) with .env fallback"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              To (Author Email)
            </label>
            <input
              type="email"
              value={toEmail}
              onChange={(e) => {
                markDirty();
                setToEmail(e.target.value);
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono font-medium text-slate-900 focus:outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Subject Line
          </label>
          <input
            type="text"
            value={subject}
            onChange={(e) => {
              markDirty();
              setSubject(e.target.value);
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-indigo-500 focus:bg-white"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Personalized Email Body (Editable)
            </label>
            <span className="text-[10px] text-slate-400">
              {hasUnsavedEdits ? 'Unsaved edits (protected from auto-refresh)' : 'Review and adjust text before approving'}
            </span>
          </div>
          <textarea
            rows={7}
            value={body}
            onChange={(e) => {
              markDirty();
              setBody(e.target.value);
            }}
            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 leading-relaxed font-sans focus:outline-none focus:border-indigo-500 focus:bg-white resize-y"
          />
        </div>

        {/* Footer Actions */}
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleGenerateDraft(true)}
              disabled={isGenerating || isSending || isSavingDraft}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title="Have Gemini AI re-craft the email from chat context"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
              <span>{isGenerating ? 'Regenerating...' : 'Regenerate with AI'}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSavingDraft || isSending || isGenerating}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title="Save draft edits without sending yet"
            >
              {isSavingDraft ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
            </button>
            <button
              onClick={handleDismiss}
              disabled={isSending}
              className="px-2.5 py-1.5 text-slate-400 hover:text-slate-600 text-xs font-medium cursor-pointer"
            >
              Dismiss
            </button>
          </div>

          <button
            onClick={handleSendEmail}
            disabled={isSending || isGenerating}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
          >
            {isSending ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Sending from {senderEmail}...</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Approve &amp; Send Email ({senderEmail})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
