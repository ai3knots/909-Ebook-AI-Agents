'use client';

import React, { useState, useRef, useEffect } from 'react';
import { 
  Paperclip, 
  Smile, 
  Send, 
  ThumbsUp, 
  Heart, 
  X, 
  Image as ImageIcon, 
  FileText, 
  Loader2,
  Mic,
  Square,
  Trash2,
  Volume2
} from 'lucide-react';
import toast from 'react-hot-toast';
import ChatEmojiPicker from './ChatEmojiPicker';

export interface AttachmentItem {
  type: 'image' | 'file' | 'audio' | 'video';
  url: string;
  name?: string;
  size?: number;
}

interface ChatReplyInputProps {
  draft: string;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  onSend: (overrideText?: string, attachments?: AttachmentItem[]) => Promise<void>;
  isSending: boolean;
  platform: 'messenger' | 'instagram' | 'web';
  hasSenderPsid: boolean;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function ChatReplyInput({
  draft,
  setDraft,
  onSend,
  isSending,
  platform,
  hasSenderPsid,
}: ChatReplyInputProps) {
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentItem[]>([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeEmojiCategory, setActiveEmojiCategory] = useState(0);

  // Audio recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isMessenger = platform === 'messenger';
  const isInstagram = platform === 'instagram';

  // Cleanup active recording stream on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.size > 25 * 1024 * 1024) {
      toast.error('File size exceeds 25MB limit.');
      return;
    }

    setIsUploadingAttachment(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/chats/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Upload failed');
      }

      const isAudio =
        data.type === 'audio' ||
        file.type.startsWith('audio/') ||
        Boolean(file.name.match(/\.(mp3|wav|ogg|m4a|aac|webm|opus)/i));
      const isImg =
        data.type === 'image' ||
        file.type.startsWith('image/') ||
        Boolean(file.name.match(/\.(jpeg|jpg|png|gif|webp)/i));

      setPendingAttachments((prev) => [
        ...prev,
        {
          type: isAudio ? 'audio' : isImg ? 'image' : 'file',
          url: data.url,
          name: data.name || file.name,
          size: data.size || file.size,
        },
      ]);
      toast.success(`Attached "${file.name}"`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload attachment');
    } finally {
      setIsUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleStartRecording = async () => {
    try {
      if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
        toast.error('Microphone audio recording is not supported in this browser.');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      let mimeType = 'audio/webm';
      if (typeof MediaRecorder !== 'undefined') {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
          mimeType = 'audio/ogg';
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.start(100);
      setIsRecording(true);
      setRecordingDuration(0);

      timerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Error starting audio recording:', err);
      toast.error(err.message || 'Microphone access denied. Please allow microphone permission.');
    }
  };

  const handleStopRecording = (discard: boolean = false) => {
    if (!mediaRecorderRef.current) return;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());

      if (discard) {
        audioChunksRef.current = [];
        setIsRecording(false);
        setRecordingDuration(0);
        toast('Voice note discarded', { icon: '🗑️' });
        return;
      }

      const mimeType = recorder.mimeType || 'audio/webm';
      const ext = mimeType.includes('mp4') ? '.mp4' : mimeType.includes('ogg') ? '.ogg' : '.webm';
      const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });

      if (audioBlob.size < 100) {
        toast.error('Voice note too short or empty.');
        setIsRecording(false);
        setRecordingDuration(0);
        return;
      }

      setIsUploadingAttachment(true);
      setIsRecording(false);

      try {
        const formData = new FormData();
        const filename = `voice_note_${Date.now()}${ext}`;
        formData.append('file', audioBlob, filename);

        const res = await fetch('/api/chats/upload', {
          method: 'POST',
          body: formData,
        });
        const data = await res.json();
        if (!data.success) {
          throw new Error(data.error || 'Failed to upload voice note');
        }

        setPendingAttachments((prev) => [
          ...prev,
          {
            type: 'audio',
            url: data.url,
            name: `Voice Note (${formatDuration(recordingDuration)})`,
            size: audioBlob.size,
          },
        ]);
        toast.success('Voice note recorded & attached!');
      } catch (err: any) {
        toast.error(err.message || 'Failed to upload voice note');
      } finally {
        setIsUploadingAttachment(false);
        setRecordingDuration(0);
      }
    };

    recorder.stop();
  };

  const handleRemoveAttachment = (index: number) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => prev + emoji);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!draft.trim() && pendingAttachments.length === 0) return;
    const currentAttachments = [...pendingAttachments];
    setPendingAttachments([]);
    onSend(undefined, currentAttachments);
  };

  const handleSendQuickReaction = (reaction: string) => {
    onSend(reaction, []);
  };

  const isInputDisabled = isSending || ((isMessenger || isInstagram) && !hasSenderPsid);

  return (
    <div className="relative border-t border-slate-200/90 bg-white p-3 sm:p-4">
      {/* Floating Emoji Picker Popover */}
      {showEmojiPicker && (
        <ChatEmojiPicker
          onSelectEmoji={handleInsertEmoji}
          onClose={() => setShowEmojiPicker(false)}
        />
      )}

      {/* Pending Attachments Chips (Images, Audio, Docs) */}
      {pendingAttachments.length > 0 && (
        <div className="flex items-center gap-2 mb-2.5 flex-wrap">
          {pendingAttachments.map((att, idx) => (
            <div
              key={idx}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs animate-fadeIn ${
                att.type === 'audio'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : att.type === 'image'
                  ? 'bg-blue-50 border-blue-200 text-blue-900'
                  : 'bg-slate-100 border-slate-200 text-slate-800'
              }`}
            >
              {att.type === 'image' ? (
                <ImageIcon size={14} className="text-blue-600 shrink-0" />
              ) : att.type === 'audio' ? (
                <Volume2 size={14} className="text-amber-600 shrink-0 animate-pulse" />
              ) : (
                <FileText size={14} className="text-indigo-600 shrink-0" />
              )}
              <span className="font-semibold truncate max-w-[160px]">{att.name || 'Attachment'}</span>
              <button
                type="button"
                onClick={() => handleRemoveAttachment(idx)}
                className="p-0.5 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                title="Remove attachment"
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* When actively recording voice note: Full Recording Control Bar */}
      {isRecording ? (
        <div className="flex items-center justify-between gap-3 p-2.5 bg-rose-50/80 border border-rose-200 rounded-2xl animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-600"></span>
            </span>
            <span className="text-xs font-black text-rose-800 uppercase tracking-wider">
              Recording Voice Note
            </span>
            <span className="font-mono text-xs font-bold text-rose-900 bg-white/80 px-2 py-0.5 rounded border border-rose-200">
              {formatDuration(recordingDuration)}
            </span>
          </div>

          {/* Simulated recording sound wave bars */}
          <div className="hidden sm:flex items-center gap-1">
            {[40, 80, 50, 100, 60, 90, 45, 85].map((h, i) => (
              <span
                key={i}
                style={{ height: `${h * 0.2}px` }}
                className="w-1 bg-rose-500 rounded-full animate-pulse"
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleStopRecording(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-rose-100 text-rose-700 text-xs font-bold border border-rose-200 transition-colors cursor-pointer"
              title="Discard recording"
            >
              <Trash2 size={13} />
              <span>Cancel</span>
            </button>

            <button
              type="button"
              onClick={() => handleStopRecording(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:opacity-90 text-white text-xs font-black shadow-sm transition-transform active:scale-95 cursor-pointer"
              title="Stop and attach voice note"
            >
              <Square size={13} className="fill-current" />
              <span>Attach Voice Note</span>
            </button>
          </div>
        </div>
      ) : (
        /* Regular Input Form with Attachment, Voice Mic & Emoji Controls */
        <form className="flex items-end gap-2" onSubmit={handleSubmit}>
          {/* Hidden File Input (supports images, audio clips, documents) */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept="image/*,audio/*,.pdf,.doc,.docx"
            className="hidden"
          />

          {/* Left Action Buttons: Attachment, Mic Record & Emoji */}
          <div className="flex items-center gap-1 pb-1">
            {/* File Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploadingAttachment || isSending}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isMessenger
                  ? 'text-[#0084FF] hover:bg-blue-50'
                  : isInstagram
                  ? 'text-pink-600 hover:bg-pink-50'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Send attachment (Audio, Voice Note, Image, Document)"
            >
              {isUploadingAttachment ? (
                <Loader2 size={18} className="animate-spin text-amber-500" />
              ) : (
                <Paperclip size={18} />
              )}
            </button>

            {/* Voice Note Record Microphone Button */}
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={isUploadingAttachment || isSending || isInputDisabled}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isMessenger
                  ? 'text-[#0084FF] hover:bg-blue-50'
                  : isInstagram
                  ? 'text-pink-600 hover:bg-pink-50'
                  : 'text-amber-600 hover:bg-amber-50'
              }`}
              title="Record and send voice note"
            >
              <Mic size={18} />
            </button>

            {/* Emoji Drawer Toggle Button */}
            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              disabled={isSending}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                showEmojiPicker
                  ? 'bg-amber-100 text-amber-800'
                  : isMessenger
                  ? 'text-[#0084FF] hover:bg-blue-50'
                  : isInstagram
                  ? 'text-pink-600 hover:bg-pink-50'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Insert emoji"
            >
              <Smile size={18} />
            </button>
          </div>

          {/* Capsule / Pill Input */}
          <div
            className={`flex-1 rounded-2xl border px-3 py-1.5 transition-all ${
              isMessenger
                ? 'bg-[#F0F2F5] border-slate-200/80 focus-within:bg-white focus-within:border-[#0084FF] focus-within:ring-2 focus-within:ring-[#0084FF]/20'
                : isInstagram
                ? 'bg-white border-slate-200 focus-within:border-pink-500 focus-within:ring-2 focus-within:ring-pink-500/20'
                : 'bg-white border-slate-200 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/20'
            }`}
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                isInstagram
                  ? hasSenderPsid
                    ? 'Message Instagram DM author...'
                    : 'No Instagram sender ID'
                  : isMessenger
                  ? hasSenderPsid
                    ? 'Message Meta Messenger author...'
                    : 'No Messenger sender ID'
                  : 'Send a live reply to website visitor...'
              }
              disabled={isInputDisabled}
              rows={1}
              className="w-full resize-none bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none font-medium max-h-32 leading-relaxed"
            />
          </div>

          {/* Dynamic Send Button or Native One-Tap Reaction */}
          {draft.trim() || pendingAttachments.length > 0 ? (
            <button
              type="submit"
              disabled={isInputDisabled}
              className={`inline-flex items-center justify-center p-2.5 rounded-full text-white shadow-sm transition-all cursor-pointer disabled:opacity-50 active:scale-95 shrink-0 ${
                isMessenger
                  ? 'bg-[#0084FF] hover:bg-blue-600 shadow-blue-500/25'
                  : isInstagram
                  ? 'bg-gradient-to-r from-[#833ab4] via-[#c13584] to-[#fd1d1d] hover:opacity-95 shadow-purple-500/25'
                  : 'bg-gradient-to-r from-amber-500 to-orange-600 hover:opacity-95 shadow-amber-500/25'
              }`}
              title="Send message"
            >
              {isSending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
            </button>
          ) : (
            /* Native Shortcut Reaction when input is empty (Messenger Thumbs Up or Instagram Heart) */
            <button
              type="button"
              onClick={() => handleSendQuickReaction(isInstagram ? '❤️' : isMessenger ? '👍' : '👋')}
              disabled={isInputDisabled}
              className={`p-2.5 rounded-full transition-all cursor-pointer disabled:opacity-50 active:scale-90 shrink-0 ${
                isMessenger
                  ? 'text-[#0084FF] hover:bg-blue-50'
                  : isInstagram
                  ? 'text-rose-500 hover:bg-rose-50'
                  : 'text-amber-600 hover:bg-amber-50'
              }`}
              title={isInstagram ? 'Send Heart ❤️' : isMessenger ? 'Send Thumbs Up 👍' : 'Send Wave 👋'}
            >
              {isInstagram ? (
                <Heart size={20} className="fill-current text-rose-500" />
              ) : isMessenger ? (
                <ThumbsUp size={20} className="fill-current text-[#0084FF]" />
              ) : (
                <Send size={18} className="text-slate-400" />
              )}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
