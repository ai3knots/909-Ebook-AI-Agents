'use client';

import React, { useState, useEffect, useTransition } from 'react';
import {
  Clock,
  Sparkles,
  Zap,
  Eye,
  Bot,
  Save,
  RotateCcw,
  Sliders,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getChatDelayConfig,
  saveChatDelayConfig,
} from '@/actions/chatConfig.actions';
import { calculatePhaseSplit } from '@/lib/chatConfig';
import StaticMessagesAndDelaySettingsCard from '@/components/live-chat/StaticMessagesAndDelaySettingsCard';

interface ChatConfigCardProps {
  channel?: 'live' | 'smm';
  onConfigChanged?: (config: { delayEnabled: boolean; delaySeconds: number }) => void;
  className?: string;
  theme?: 'dark' | 'light';
}

export default function ChatConfigCard({
  channel = 'live',
  onConfigChanged,
  className = '',
  theme = 'dark',
}: ChatConfigCardProps) {
  const isLive = channel === 'live';
  const [delayEnabled, setDelayEnabled] = useState(true);
  const [delaySeconds, setDelaySeconds] = useState(isLive ? 20 : 30);
  const [isLoading, setIsLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [hasChanges, setHasChanges] = useState(false);

  // Load config when channel changes or on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setIsLoading(true);
        const res = await getChatDelayConfig(channel);
        if (mounted && res.success) {
          setDelayEnabled(res.delayEnabled);
          setDelaySeconds(res.delaySeconds);
          setHasChanges(false);
          if (onConfigChanged) {
            onConfigChanged({
              delayEnabled: res.delayEnabled,
              delaySeconds: res.delaySeconds,
            });
          }
        }
      } catch (err) {
        console.error('Failed to load chat delay config:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [channel]);

  const { silentSeconds, typingSeconds } = calculatePhaseSplit(delaySeconds);

  const handleSave = (newEnabled = delayEnabled, newSeconds = delaySeconds) => {
    startTransition(async () => {
      const res = await saveChatDelayConfig({
        delayEnabled: newEnabled,
        delaySeconds: newSeconds,
        channel,
      });
      if (res.success) {
        setHasChanges(false);
        const channelLabel = isLive ? 'Website Live Chat' : 'SMM Messenger';
        toast.success(
          newEnabled && newSeconds > 0
            ? `${channelLabel} delay saved: ${newSeconds}s natural pacing active!`
            : `${channelLabel} instant mode active (No delay).`,
          { icon: '⏱️' }
        );
        if (onConfigChanged) {
          onConfigChanged({
            delayEnabled: res.delayEnabled,
            delaySeconds: res.delaySeconds,
          });
        }
      } else {
        toast.error(res.error || 'Failed to update chat config');
      }
    });
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setDelaySeconds(val);
    setHasChanges(true);
    // Notify parent immediately so sandbox reflects the adjusted delay in real time
    if (onConfigChanged) {
      onConfigChanged({
        delayEnabled,
        delaySeconds: val,
      });
    }
  };

  const handleSliderCommit = () => {
    handleSave(delayEnabled, delaySeconds);
  };

  const handleToggleEnabled = () => {
    const next = !delayEnabled;
    setDelayEnabled(next);
    handleSave(next, delaySeconds);
  };

  const handlePreset = (seconds: number) => {
    const nextEnabled = seconds > 0;
    setDelaySeconds(seconds);
    setDelayEnabled(nextEnabled);
    handleSave(nextEnabled, seconds);
  };

  const isDark = theme === 'dark';

    const presets = isLive
    ? [
        { sec: 0, label: '0s (Instant)' },
        { sec: 5, label: '5s (Rapid Web)' },
        { sec: 10, label: '10s (Fast)' },
        { sec: 20, label: '20s (Default)' },
        { sec: 30, label: '30s (Deliberate)' },
      ]
    : [
        { sec: 10, label: '10s (Fast)' },
        { sec: 20, label: '20s (Balanced)' },
        { sec: 30, label: '30s (Default Meta)' },
        { sec: 45, label: '45s (Deliberate)' },
      ];

  return (
    <div
      className={`rounded-2xl border transition-all shadow-xl overflow-hidden ${
        isDark
          ? isLive
            ? 'bg-gradient-to-r from-slate-900 via-amber-950/20 to-slate-900 border-amber-500/25 p-5 lg:p-6'
            : 'bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border-indigo-500/25 p-5 lg:p-6'
          : 'bg-white border-slate-200 p-6 shadow-sm'
      } ${className}`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-bold">
            <Sliders className="w-3 h-3 text-amber-400" />
            <span>{isLive ? 'Website Live Chat Pacing' : 'SMM Social Chat Pacing'}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
          </div>
          <h3 className={`text-base lg:text-lg font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {isLive
              ? 'Website Live Chat AI Response Delay & Typing Simulation'
              : 'SMM Social Media AI Response Delay & Debouncing (Meta / Instagram)'}
          </h3>
          <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'} max-w-xl leading-relaxed`}>
            {isLive
              ? 'Controls the pacing and typing simulation for website visitors. Configure instant responses (~300ms) or natural consultant delays with silent read & typing dots.'
              : 'Configures the human-like delay and multi-message batching window across live Meta Messenger and Instagram Direct.'}
          </p>
        </div>

        {/* Global Live Toggle Switch */}
        <div className="flex items-center gap-3 self-start sm:self-center">
          <div className="text-right">
            <span className={`block text-xs font-bold ${delayEnabled && delaySeconds > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
              {delayEnabled && delaySeconds > 0 ? `${delaySeconds}s Delay Active` : 'Instant (No Delay)'}
            </span>
            <span className="block text-[10px] text-slate-500">
              {isLive ? 'Live Web Channel' : 'Meta Messenger'}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={delayEnabled && delaySeconds > 0}
            onClick={handleToggleEnabled}
            disabled={isPending || isLoading}
            className={`relative inline-flex h-6 w-12 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2 ${
              delayEnabled && delaySeconds > 0 ? 'bg-amber-500' : 'bg-slate-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                delayEnabled && delaySeconds > 0 ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Main Controls */}
      <div className="mt-5 space-y-5">
        {/* Slider Controls */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'} flex items-center gap-1.5`}>
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Adjust Response Delay
            </label>

            <div className="flex items-center gap-2">
              <span className="font-mono text-xl font-black text-amber-400 bg-amber-500/10 px-3 py-1 rounded-lg border border-amber-500/30">
                {delaySeconds === 0 ? '0s (Instant)' : `${delaySeconds}s`}
              </span>
              {isLive && delaySeconds === 20 && (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded border border-emerald-400/30">
                  Recommended Web
                </span>
              )}
              {!isLive && delaySeconds === 30 && (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded border border-emerald-400/30">
                  Recommended Meta
                </span>
              )}
            </div>
          </div>

          {/* Interactive Range Slider */}
          <div className="relative pt-1">
            <input
              type="range"
              min={isLive ? "0" : "5"}
              max="60"
              step="1"
              value={delaySeconds}
              onChange={handleSliderChange}
              onMouseUp={handleSliderCommit}
              onTouchEnd={handleSliderCommit}
              disabled={!delayEnabled || isPending}
              className={`w-full h-2.5 rounded-lg appearance-none cursor-pointer transition-all ${
                delayEnabled
                  ? 'bg-slate-800 accent-amber-500 hover:accent-amber-400'
                  : 'bg-slate-800/50 accent-slate-600 opacity-50 cursor-not-allowed'
              }`}
            />

            {/* Scale markers */}
            <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1 px-1">
              <span>{isLive ? '0s (Instant)' : '5s (Rapid)'}</span>
              <span>15s</span>
              <span className="text-amber-400 font-bold">{isLive ? '20s (Balanced)' : '30s (Default Meta)'}</span>
              <span>45s</span>
              <span>60s (Slow)</span>
            </div>
          </div>
        </div>

        {/* Phase Breakdown Visualizer */}
        {delaySeconds > 0 ? (
          <div className={`p-4 rounded-xl border space-y-3 ${isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-semibold text-[11px] uppercase tracking-wider">
                Human Pacing Breakdown
              </span>
              <span className="text-slate-400 text-[11px]">
                Total Turn Window: <span className="text-white font-bold font-mono">{delaySeconds}s</span>
              </span>
            </div>

            {/* Proportional visual bar */}
            <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden flex border border-slate-800">
              <div
                style={{ width: `${(silentSeconds / Math.max(delaySeconds, 1)) * 100}%` }}
                className="bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-300"
                title={`Silent Reading Pause: ${silentSeconds}s`}
              />
              <div
                style={{ width: `${(typingSeconds / Math.max(delaySeconds, 1)) * 100}%` }}
                className="bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300"
                title={`Typing Indicator: ${typingSeconds}s`}
              />
            </div>

            {/* Legend */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
              <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300">
                <Eye className="w-4 h-4 text-blue-400 flex-shrink-0" />
                <div>
                  <span className="block font-bold">Phase 1: Silent Reading ({silentSeconds}s)</span>
                  <span className="text-[10px] text-blue-400/80">
                    Marks Seen receipt. Batches multiple rapid texts silently without typing dots.
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300">
                <Bot className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <div>
                  <span className="block font-bold">Phase 2: Typing Dots ({typingSeconds}s)</span>
                  <span className="text-[10px] text-amber-400/80">
                    Shows typing indicator bubbles before delivering the finalized response.
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 text-xs text-emerald-300 flex items-center gap-2.5">
            <Zap className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>
              <strong>Instant JSON Mode Active:</strong> Responses are returned immediately (~300ms) with zero silent pause or typing delay.
            </span>
          </div>
        )}

        {/* Quick Preset Buttons & Save Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500 text-[10px] uppercase font-bold mr-1">Presets:</span>
            {presets.map(({ sec, label }) => (
              <button
                key={sec}
                type="button"
                onClick={() => handlePreset(sec)}
                disabled={isPending}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  delaySeconds === sec && (sec === 0 || delayEnabled)
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                    : 'bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {hasChanges && (
            <button
              type="button"
              onClick={() => handleSave(delayEnabled, delaySeconds)}
              disabled={isPending}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-lg shadow-emerald-900/30 transition-all cursor-pointer animate-pulse"
            >
              <Save className="w-3.5 h-3.5" />
              Save Config
            </button>
          )}
        </div>
      </div>
      {isLive && (
        <div className="mt-6">
          <StaticMessagesAndDelaySettingsCard
            mode="standalone"
            theme={theme}
            externalInteractedDelay={delaySeconds}
            onExternalDelaySynced={(sec) => {
              setDelaySeconds(sec);
              setHasChanges(false);
              onConfigChanged?.({ delayEnabled, delaySeconds: sec });
            }}
          />
        </div>
      )}
    </div>
  );
}
