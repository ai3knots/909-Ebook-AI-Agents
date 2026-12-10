'use client';

import React, { useState, useEffect } from 'react';
import {
  Code2,
  Copy,
  Check,
  ExternalLink,
  RotateCcw,
  Save,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal, Button } from '@/components/ui';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import { saveWidgetControllerConfigAction } from '@/actions/widgetController.actions';
import {
  buildWidgetControllerSnippet,
  DEFAULT_WIDGET_CONTROLLER_CONFIG,
  type WidgetControllerConfig,
} from '@/lib/widgetControllerConfig';

interface WidgetEmbedCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: WidgetControllerConfig;
  onConfigUpdated: (nextConfig: WidgetControllerConfig) => void;
}

export default function WidgetEmbedCodeModal({
  isOpen,
  onClose,
  config,
  onConfigUpdated,
}: WidgetEmbedCodeModalProps) {
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [draft, setDraft] = useState<WidgetControllerConfig>(config);
  const [activeOrigin, setActiveOrigin] = useState<string>('');

  useEffect(() => {
    setDraft(config);
  }, [config]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setActiveOrigin(window.location.origin);
    }
  }, []);

  const { execute: saveUrls, isLoading: isSaving } = useAsyncAction(
    saveWidgetControllerConfigAction,
    { errorMessage: 'Failed to save widget script URLs.' }
  );

  const embedSnippet = buildWidgetControllerSnippet(activeOrigin || undefined);

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopied(true);
      toast.success('Controller embed script copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy automatically — please select and copy the code.');
    }
  };

  const handleSaveAdvanced = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveUrls([
      {
        aiScriptUrl: draft.aiScriptUrl,
        humanTimeScriptUrl: draft.humanTimeScriptUrl,
        humanEmbedScriptUrl: draft.humanEmbedScriptUrl,
        humanDataSite: draft.humanDataSite,
        humanDataBrand: draft.humanDataBrand,
      },
    ]);
    if (res?.success && res.config) {
      onConfigUpdated(res.config);
      toast.success('Widget script URLs updated and verified live.');
    }
  };

  const handleResetDefaults = () => {
    setDraft((prev) => ({
      ...DEFAULT_WIDGET_CONTROLLER_CONFIG,
      activeWidget: prev.activeWidget,
      updatedAt: prev.updatedAt,
    }));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      headerVariant="dark"
      icon={<Code2 className="w-5 h-5" />}
      title="Conditional Widget Controller"
      subtitle="Install once on your website — switch AI & Human widgets anytime from the Dashboard"
      footer={
        <>
          <a
            href="/widget-controller-preview.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors mr-auto"
          >
            <span>Test Live Controller</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Live Status Banner */}
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-emerald-950">
                Currently Serving:{' '}
                <span className="uppercase">
                  {config.activeWidget === 'ai' ? 'AI Widget (Michael)' : 'Human LiveChat (360Cloud)'}
                </span>
              </p>
              <p className="text-[11px] text-emerald-700 truncate">
                Single-hop zero-cache delivery • Auto-retry backoff • Mutual-exclusion lock active
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase shrink-0">
            {config.activeWidget === 'ai' ? 'AI Live' : 'Human Live'}
          </span>
        </div>

        {/* Single Permanent Embed Snippet */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
              Permanent Website Embed Code (Paste Once)
            </label>
            <Button
              size="xs"
              variant={copied ? 'success' : 'primary'}
              onClick={handleCopySnippet}
              leftIcon={copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            >
              {copied ? 'Copied' : 'Copy Script'}
            </Button>
          </div>
          <pre className="p-3.5 rounded-xl bg-slate-950 text-sky-300 font-mono text-xs overflow-x-auto border border-slate-800 select-all">
            <code>{embedSnippet}</code>
          </pre>
          <p className="text-[11px] text-slate-500">
            Replace both old AI and Human widget scripts on your marketing website with this single tag before{' '}
            <code className="text-slate-700 font-semibold">&lt;/body&gt;</code>.{' '}
            <span className="font-semibold text-slate-700">
              ai.marketingandpublishingstudiollc.com always stays AI-only (including previews).
            </span>
          </p>
        </div>

        {/* Collapsible Advanced Script URLs */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between text-xs font-bold text-slate-700 transition-colors cursor-pointer"
          >
            <span>Advanced: Target Widget Script URLs & Attributes</span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <form onSubmit={handleSaveAdvanced} className="p-4 space-y-3 bg-white border-t border-slate-200">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  AI Widget Script URL
                </label>
                <input
                  type="url"
                  value={draft.aiScriptUrl}
                  onChange={(e) => setDraft({ ...draft, aiScriptUrl: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-amber-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Human Time Script URL (Step 1)
                  </label>
                  <input
                    type="url"
                    value={draft.humanTimeScriptUrl}
                    onChange={(e) => setDraft({ ...draft, humanTimeScriptUrl: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Human Embed Script URL (Step 2)
                  </label>
                  <input
                    type="url"
                    value={draft.humanEmbedScriptUrl}
                    onChange={(e) => setDraft({ ...draft, humanEmbedScriptUrl: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Human data-site
                  </label>
                  <input
                    type="url"
                    value={draft.humanDataSite}
                    onChange={(e) => setDraft({ ...draft, humanDataSite: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Human data-brand
                  </label>
                  <input
                    type="text"
                    value={draft.humanDataBrand}
                    onChange={(e) => setDraft({ ...draft, humanDataBrand: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-amber-500"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={handleResetDefaults}
                  leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                >
                  Reset Defaults
                </Button>
                <Button
                  type="submit"
                  size="xs"
                  variant="primary"
                  loading={isSaving}
                  loadingText="Saving..."
                  leftIcon={<Save className="w-3.5 h-3.5" />}
                >
                  Save Script URLs
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Modal>
  );
}
