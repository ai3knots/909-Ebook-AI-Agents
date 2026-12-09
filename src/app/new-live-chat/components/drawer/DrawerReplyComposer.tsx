'use client';

import React, { useRef, useState } from 'react';
import { Loader2, Paperclip, Send, X } from 'lucide-react';
import toast from 'react-hot-toast';

export interface DrawerReplyAttachment {
  type: 'image' | 'file' | 'audio' | 'video';
  url: string;
  name?: string;
  size?: number;
}

interface DrawerReplyComposerProps {
  chatId: string;
  replyDraft: Record<string, string>;
  setReplyDraft: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  sendingReplyId: string | null;
  onSendAdminReply: (chatId: string, attachments?: DrawerReplyAttachment[]) => void;
}

export default function DrawerReplyComposer({
  chatId,
  replyDraft,
  setReplyDraft,
  sendingReplyId,
  onSendAdminReply,
}: DrawerReplyComposerProps) {
  const [replyAttachments, setReplyAttachments] = useState<Record<string, DrawerReplyAttachment[]>>({});
  const [uploadingChatId, setUploadingChatId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAdminFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!chatId || !file) return;
    setUploadingChatId(chatId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/chats/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Upload failed');
      }
      setReplyAttachments((prev) => ({
        ...prev,
        [chatId]: [
          ...(prev[chatId] || []),
          {
            type: data.type || 'file',
            url: data.url,
            name: data.name || file.name,
            size: data.size || file.size,
          },
        ],
      }));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload file');
    } finally {
      setUploadingChatId(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const triggerSendWithAttachments = () => {
    const atts = replyAttachments[chatId] || [];
    onSendAdminReply(chatId, atts);
    if (atts.length > 0) {
      setReplyAttachments((prev) => ({ ...prev, [chatId]: [] }));
    }
  };

  const currentAtts = replyAttachments[chatId] || [];

  return (
    <div className="p-3 bg-white border-t border-slate-200 space-y-2">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf,.doc,.docx,.txt,.md,.rtf,.mp3,.wav,.m4a,.mp4"
        onChange={handleAdminFileUpload}
        className="hidden"
      />
      {currentAtts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {currentAtts.map((att, aIdx) => (
            <div
              key={aIdx}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700"
            >
              <span className="truncate max-w-[140px]">{att.name || 'File'}</span>
              <button
                type="button"
                onClick={() =>
                  setReplyAttachments((prev) => ({
                    ...prev,
                    [chatId]: (prev[chatId] || []).filter((_, i) => i !== aIdx),
                  }))
                }
                className="text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadingChatId === chatId}
          title="Attach image or document"
          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 disabled:opacity-40 cursor-pointer"
        >
          {uploadingChatId === chatId ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Paperclip className="w-3.5 h-3.5" />
          )}
        </button>
        <textarea
          rows={2}
          value={replyDraft[chatId] || ''}
          onChange={(e) =>
            setReplyDraft((prev) => ({
              ...prev,
              [chatId]: e.target.value,
            }))
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              triggerSendWithAttachments();
            }
          }}
          placeholder="Type a live reply (Shift+Enter for new line, Enter to send)..."
          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-amber-500 focus:bg-white resize-y min-h-[42px] max-h-36 leading-relaxed"
        />
        <button
          onClick={triggerSendWithAttachments}
          disabled={
            (!replyDraft[chatId]?.trim() && currentAtts.length === 0) ||
            uploadingChatId === chatId ||
            sendingReplyId === chatId
          }
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {sendingReplyId === chatId ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>Send</span>
        </button>
      </div>
    </div>
  );
}

