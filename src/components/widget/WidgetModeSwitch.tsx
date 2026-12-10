'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, Headset, Code2, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import { setWidgetModeAction } from '@/actions/widgetController.actions';
import type { WidgetControllerConfig, WidgetMode } from '@/lib/widgetControllerConfig';
import WidgetEmbedCodeModal from './WidgetEmbedCodeModal';

interface WidgetModeSwitchProps {
  initialConfig: WidgetControllerConfig;
  variant?: 'light' | 'dark';
}

async function verifyLiveWidgetMode(expectedMode: WidgetMode): Promise<boolean> {
  try {
    const res = await fetch(`/api/widget-mode?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const data = (await res.json()) as { activeWidget?: string };
    return data.activeWidget === expectedMode;
  } catch {
    return false;
  }
}

export default function WidgetModeSwitch({
  initialConfig,
  variant = 'light',
}: WidgetModeSwitchProps) {
  const router = useRouter();
  const [config, setConfig] = useState<WidgetControllerConfig>(initialConfig);
  const [modalOpen, setModalOpen] = useState(false);

  const { execute: switchMode, isLoading } = useAsyncAction(setWidgetModeAction, {
    errorMessage: 'Failed to switch website widget.',
  });

  const handleSelectMode = async (nextMode: WidgetMode) => {
    if (isLoading || config.activeWidget === nextMode) return;

    const result = await switchMode([nextMode]);
    if (!result?.success || !result.config) return;

    setConfig(result.config);
    const verified = await verifyLiveWidgetMode(nextMode);
    const label = nextMode === 'ai' ? 'AI Widget' : 'Human LiveChat Widget';

    if (verified) {
      toast.success(`Verified Live: Website switched to ${label}`);
    } else {
      toast.success(`Saved: Website switched to ${label}`);
    }
    router.refresh();
  };

  const isDark = variant === 'dark';
  const containerClass = isDark
    ? 'inline-flex items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs'
    : 'inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200 shadow-xs';

  const getBtnClass = (mode: WidgetMode) => {
    const active = config.activeWidget === mode;
    if (active) {
      return mode === 'ai'
        ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-xs'
        : 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs';
    }
    return isDark
      ? 'text-slate-300 hover:text-white hover:bg-white/10'
      : 'text-slate-600 hover:text-slate-900 hover:bg-white';
  };

  return (
    <>
      <div
        className={containerClass}
        role="group"
        aria-label="Website Chat Widget Switch"
      >
        <button
          type="button"
          disabled={isLoading}
          onClick={() => handleSelectMode('ai')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${getBtnClass('ai')}`}
          title="Switch live website to AI Chat Widget (Michael)"
        >
          {isLoading && config.activeWidget !== 'ai' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Bot className="w-3.5 h-3.5" />
          )}
          <span>AI Widget</span>
          {config.activeWidget === 'ai' && (
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          )}
        </button>

        <button
          type="button"
          disabled={isLoading}
          onClick={() => handleSelectMode('human')}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 ${getBtnClass('human')}`}
          title="Switch live website to Human LiveChat Widget (360Cloud)"
        >
          {isLoading && config.activeWidget !== 'human' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Headset className="w-3.5 h-3.5" />
          )}
          <span>Human Widget</span>
          {config.activeWidget === 'human' && (
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isDark
              ? 'text-slate-300 hover:text-white hover:bg-white/15'
              : 'text-slate-500 hover:text-slate-900 hover:bg-white'
          }`}
          title="View & Copy Single Embed Script Code"
          aria-label="View Embed Script Code"
        >
          <Code2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <WidgetEmbedCodeModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        config={config}
        onConfigUpdated={setConfig}
      />
    </>
  );
}
