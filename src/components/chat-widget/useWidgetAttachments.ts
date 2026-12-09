'use client';

import { useState, useRef } from 'react';
import toast from 'react-hot-toast';
import type { WidgetAttachment } from './types';

export function useWidgetAttachments({
  inputRef,
  resetInactivityTimer,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  resetInactivityTimer: () => void;
}) {
  const [pendingAttachments, setPendingAttachments] = useState<WidgetAttachment[]>([]);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadWidgetFile = async (file: File) => {
    if (file.size > 15 * 1024 * 1024) {
      toast.error('File must be 15 MB or smaller.');
      return;
    }
    const localPreviewUrl = file.type.startsWith('image/')
      ? URL.createObjectURL(file)
      : undefined;

    setIsUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/chats/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Upload failed');
      }
      setPendingAttachments((prev) => [
        ...prev,
        {
          type: data.type || 'file',
          url: data.url,
          previewUrl: localPreviewUrl,
          name: data.name || file.name,
          size: data.size || file.size,
        },
      ]);
      resetInactivityTimer();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload file');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleWidgetFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (let i = 0; i < Math.min(files.length, 3); i++) {
      await uploadWidgetFile(files[i]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  const handleWidgetPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const pastedFile = item.getAsFile();
        if (pastedFile) {
          e.preventDefault();
          await uploadWidgetFile(pastedFile);
        }
      }
    }
  };

  const removeAttachment = (idx: number) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  return {
    pendingAttachments,
    setPendingAttachments,
    isUploadingAttachment,
    fileInputRef,
    handleWidgetFileSelect,
    handleWidgetPaste,
    removeAttachment,
  };
}
