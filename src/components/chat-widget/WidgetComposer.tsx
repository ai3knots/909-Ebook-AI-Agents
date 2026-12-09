'use client';

import React from 'react';
import { Send, Paperclip, FileText, X, Loader2 } from 'lucide-react';
import type { WidgetAttachment } from './types';

export function WidgetComposer({
  companyName,
  inputValue,
  inputRef,
  fileInputRef,
  pendingAttachments,
  isUploadingAttachment,
  isCalling,
  onInputChange,
  onKeyDown,
  onPaste,
  onFileSelect,
  onRemoveAttachment,
  onSubmit,
}: {
  companyName: string;
  inputValue: string;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  pendingAttachments: WidgetAttachment[];
  isUploadingAttachment: boolean;
  isCalling: boolean;
  onInputChange: (value: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (index: number) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="p-3.5 bg-white border-t border-slate-200/80 flex-shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,.doc,.docx,.txt,.md,.rtf,.mp3,.wav,.m4a,.mp4"
        onChange={onFileSelect}
        className="hidden"
        data-testid="widget-file-input"
      />

      {pendingAttachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-2">
          {pendingAttachments.map((att, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-800"
            >
              {att.type === 'image' ? (
                <img
                  src={att.previewUrl || att.url}
                  alt={att.name || 'Preview'}
                  className="w-7 h-7 rounded-lg object-cover border border-slate-200"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
                  <FileText className="w-3.5 h-3.5" />
                </div>
              )}
              <span className="font-semibold truncate max-w-[130px]">
                {att.name || 'Attachment'}
              </span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(idx)}
                className="p-0.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                aria-label="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="flex items-end gap-1.5 bg-slate-100/90 rounded-2xl px-2.5 py-1.5 border border-slate-200/80 focus-within:border-[color:var(--wt-accent)] focus-within:bg-white focus-within:ring-2 focus-within:ring-[color:var(--wt-accent)]/20 transition-all"
      >
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploadingAttachment || isCalling}
          title="Attach book cover, illustration, or manuscript (JPG, PNG, PDF, DOC, TXT)"
          aria-label="Attach image or file"
          className="p-2 mb-0.5 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 disabled:opacity-40 transition-colors flex-shrink-0 cursor-pointer"
        >
          {isUploadingAttachment ? (
            <Loader2 className="w-4 h-4 animate-spin text-[color:var(--wt-accent-mid)]" />
          ) : (
            <Paperclip className="w-4 h-4" />
          )}
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          placeholder="Type your message or paste/attach an image..."
          className="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none py-1.5 font-medium resize-none overflow-y-auto max-h-32 leading-relaxed"
        />
        <button
          type="submit"
          disabled={(!inputValue.trim() && pendingAttachments.length === 0) || isUploadingAttachment || isCalling}
          className="p-2 mb-0.5 rounded-xl bg-gradient-to-r from-[color:var(--wt-accent)] via-[color:var(--wt-accent-mid)] to-[color:var(--wt-accent-to)] text-white hover:opacity-95 disabled:opacity-30 transition-all shadow-[0_2px_8px_rgba(var(--wt-glow),0.3)] flex-shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      <div className="flex justify-center items-center px-1.5 mt-2">
        <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          {companyName}
        </span>
      </div>
    </div>
  );
}
