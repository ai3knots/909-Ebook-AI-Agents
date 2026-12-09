'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  size?: ModalSize;
  headerVariant?: 'light' | 'dark';
  footer?: React.ReactNode;
  preventClose?: boolean;
  hideHeader?: boolean;
  overlayClassName?: string;
  footerClassName?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-[420px]',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-3xl',
  '2xl': 'max-w-5xl',
};

/**
 * Reusable accessible modal shell with backdrop blur, Escape-key handling,
 * scroll lock, optional dark/light header, and sticky footer slot.
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  size = 'lg',
  headerVariant = 'dark',
  footer,
  preventClose = false,
  hideHeader = false,
  overlayClassName = 'z-50',
  footerClassName = 'justify-end',
  bodyClassName = 'p-6 overflow-y-auto',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preventClose) {
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, preventClose, onClose]);

  if (!isOpen) return null;

  const handleBackdropClick = () => {
    if (!preventClose) onClose();
  };

  return (
    <div
      className={`fixed inset-0 ${overlayClassName} flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs`}
      role="dialog"
      aria-modal="true"
      onClick={handleBackdropClick}
    >
      <div
        className={`relative w-full ${SIZE_CLASSES[size]} bg-white rounded-3xl border border-slate-200 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {!hideHeader && (
          <div
            className={
              headerVariant === 'dark'
                ? 'px-6 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0'
                : 'px-6 py-4 bg-white border-b border-slate-200 text-slate-900 flex items-center justify-between gap-3 shrink-0'
            }
          >
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2 className="text-base font-extrabold tracking-tight truncate">
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p
                    className={`text-xs truncate mt-0.5 ${
                      headerVariant === 'dark' ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={preventClose}
              aria-label="Close modal"
              className={`p-2 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                headerVariant === 'dark'
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <X size={18} />
            </button>
          </div>
        )}

        <div className={`flex-1 min-h-0 ${bodyClassName}`}>{children}</div>

        {footer && (
          <div className={`px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center gap-2.5 shrink-0 ${footerClassName}`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
