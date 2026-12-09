'use client';

import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';

export interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary';
  isLoading?: boolean;
}

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message = 'This action cannot be undone. Are you sure you want to proceed?',
  confirmText = 'Delete',
  cancelText = 'Cancel',
  variant = 'danger',
  isLoading = false,
}: ConfirmModalProps) {
  const [internalLoading, setInternalLoading] = useState(false);

  const handleConfirm = async () => {
    try {
      setInternalLoading(true);
      await onConfirm();
    } finally {
      setInternalLoading(false);
    }
  };

  const loading = isLoading || internalLoading;

  const iconColors = {
    danger: 'bg-rose-50 text-rose-600 border-rose-200/80 shadow-rose-500/10',
    warning: 'bg-amber-50 text-amber-600 border-amber-200/80 shadow-amber-500/10',
    primary: 'bg-indigo-50 text-indigo-600 border-indigo-200/80 shadow-indigo-500/10',
  }[variant];

  const Icon = variant === 'danger' ? Trash2 : AlertTriangle;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      hideHeader
      preventClose={loading}
      overlayClassName="z-[9999]"
      bodyClassName="p-6 sm:p-7"
    >
      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        disabled={loading}
        className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
        title="Close modal"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex flex-col items-center text-center">
        {/* Icon Badge */}
        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center border shadow-lg mb-4 ${iconColors}`}>
          <Icon className="w-6 h-6 animate-in zoom-in-75 duration-300" />
        </div>

        {/* Title & Message */}
        <h3 className="text-lg font-black text-slate-900 tracking-tight">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 font-medium mt-2 leading-relaxed max-w-[340px]">
          {message}
        </p>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 w-full mt-6">
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-2.5"
          >
            {cancelText}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="md"
            onClick={handleConfirm}
            loading={loading}
            loadingText={variant === 'danger' ? 'Deleting...' : 'Working...'}
            className={`flex-1 py-2.5 shadow-lg ${
              variant === 'primary'
                ? '!bg-none !bg-indigo-600 hover:!bg-indigo-700 shadow-indigo-600/25'
                : variant === 'danger'
                  ? 'shadow-rose-600/25'
                  : 'shadow-amber-500/25'
            }`}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
