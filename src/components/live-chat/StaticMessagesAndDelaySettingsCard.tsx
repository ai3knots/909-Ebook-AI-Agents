'use client';

import React, { useEffect, useState } from 'react';
import {
  MessageSquare,
  Timer,
  RotateCcw,
  Save,
  Loader2,
  Sparkles,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  LiveChatSequenceConfig,
  StaticSequenceStepConfig,
  normalizeLiveChatSequenceConfig,
} from '@/lib/liveChatSequenceConfig';
import MaxCheckInsField from './MaxCheckInsField';
import {
  getNewLiveChatRuntimeConfig,
  saveNewLiveChatRuntimeConfigAction,
  type NewLiveChatRuntimeConfig,
} from '@/actions/newLiveChatHub.actions';

interface StaticMessagesAndDelaySettingsCardProps {
  value?: LiveChatSequenceConfig;
  onChange?: (next: LiveChatSequenceConfig) => void;
  theme?: 'dark' | 'light';
  mode?: 'embedded' | 'standalone';
  advisorName?: string;
  externalInteractedDelay?: number;
  onExternalDelaySynced?: (delaySeconds: number) => void;
}

type SequenceStepKey = 'firstMessage' | 'secondMessage' | 'thirdMessage';

const STEP_META: Array<{
  key: SequenceStepKey;
  badge: string;
  title: string;
  timingHint: string;
}> = [
  {
    key: 'firstMessage',
    badge: 'Message 1',
    title: 'Initial Welcome (On Widget Open)',
    timingHint: '0s sends immediately as soon as visitor opens widget.',
  },
  {
    key: 'secondMessage',
    badge: 'Message 2',
    title: 'First Follow-Up (If No Reply)',
    timingHint: 'Default 40s after Message 1 if visitor has not replied yet.',
  },
  {
    key: 'thirdMessage',
    badge: 'Message 3',
    title: 'Final Nudge (If Still No Reply)',
    timingHint: 'Default 4s after Message 2 if visitor still has not replied.',
  },
];

function parseOptionsInput(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function StaticMessagesAndDelaySettingsCard({
  value,
  onChange,
  theme = 'dark',
  mode = 'embedded',
  advisorName = 'Alex',
  externalInteractedDelay,
  onExternalDelaySynced,
}: StaticMessagesAndDelaySettingsCardProps) {
  const isDark = theme === 'dark';
  const [standaloneRuntime, setStandaloneRuntime] = useState<NewLiveChatRuntimeConfig | null>(null);
  const [localConfig, setLocalConfig] = useState<LiveChatSequenceConfig>(
    normalizeLiveChatSequenceConfig(value)
  );
  const [optionsTextMap, setOptionsTextMap] = useState<Record<SequenceStepKey, string>>({
    firstMessage: (value?.firstMessage?.options || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.firstMessage.options).join(', '),
    secondMessage: (value?.secondMessage?.options || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.secondMessage.options).join(', '),
    thirdMessage: (value?.thirdMessage?.options || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG.thirdMessage.options).join(', '),
  });
  const [isLoadingStandalone, setIsLoadingStandalone] = useState(mode === 'standalone');
  const [isSavingStandalone, setIsSavingStandalone] = useState(false);
  const [hasLocalChanges, setHasLocalChanges] = useState(false);

  const activeConfig = mode === 'embedded' && value ? value : localConfig;

  useEffect(() => {
    if (mode !== 'embedded' || !value) return;
    setLocalConfig(value);
    setOptionsTextMap({
      firstMessage: value.firstMessage.options.join(', '),
      secondMessage: value.secondMessage.options.join(', '),
      thirdMessage: value.thirdMessage.options.join(', '),
    });
  }, [mode, value]);

  useEffect(() => {
    if (mode !== 'standalone') return;
    let mounted = true;
    setIsLoadingStandalone(true);
    getNewLiveChatRuntimeConfig()
      .then((runtime) => {
        if (!mounted || !runtime) return;
        setStandaloneRuntime(runtime);
        const normalized = normalizeLiveChatSequenceConfig(
          runtime.sequenceConfig,
          runtime.delaySeconds
        );
        setLocalConfig(normalized);
        setOptionsTextMap({
          firstMessage: normalized.firstMessage.options.join(', '),
          secondMessage: normalized.secondMessage.options.join(', '),
          thirdMessage: normalized.thirdMessage.options.join(', '),
        });
        setHasLocalChanges(false);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setIsLoadingStandalone(false);
      });
    return () => {
      mounted = false;
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'standalone' || typeof externalInteractedDelay !== 'number') return;
    setLocalConfig((prev) =>
      prev.interactedDelaySeconds === externalInteractedDelay
        ? prev
        : { ...prev, interactedDelaySeconds: externalInteractedDelay }
    );
  }, [mode, externalInteractedDelay]);

  const commitChange = (next: LiveChatSequenceConfig) => {
    setLocalConfig(next);
    setHasLocalChanges(true);
    onChange?.(next);
  };

  const updateStepField = <K extends keyof StaticSequenceStepConfig>(
    stepKey: SequenceStepKey,
    field: K,
    val: StaticSequenceStepConfig[K]
  ) => {
    const next: LiveChatSequenceConfig = {
      ...activeConfig,
      [stepKey]: {
        ...activeConfig[stepKey],
        [field]: val,
      },
    };
    commitChange(next);
  };

  const handleResetDefaults = () => {
    const defaults = normalizeLiveChatSequenceConfig(DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG);
    setOptionsTextMap({
      firstMessage: defaults.firstMessage.options.join(', '),
      secondMessage: defaults.secondMessage.options.join(', '),
      thirdMessage: defaults.thirdMessage.options.join(', '),
    });
    commitChange(defaults);
    toast('Static sequence & delays reset to defaults (0s -> 40s -> 4s, interacted 20s).', {
      icon: '🔄',
    });
  };

  const handleSaveStandalone = async () => {
    setIsSavingStandalone(true);
    try {
      const runtime = standaloneRuntime || (await getNewLiveChatRuntimeConfig());
      const res = await saveNewLiveChatRuntimeConfigAction({
        model: runtime.model,
        delayEnabled: runtime.delayEnabled,
        delaySeconds: activeConfig.interactedDelaySeconds,
        typingSpeedCps: runtime.typingSpeedCps,
        bubbleDelaySeconds: runtime.bubbleDelaySeconds,
        preTypingDelaySeconds: runtime.preTypingDelaySeconds,
        inactivitySeconds: activeConfig.postInteractionInactivitySeconds,
        sequenceConfig: activeConfig,
        advisorPersona: runtime.advisorPersona,
        advisorName: runtime.advisorName,
        voiceAgentId: runtime.voiceAgentId,
        voiceAgentName: runtime.voiceAgentName,
        outboundPhoneNumberId: runtime.outboundPhoneNumberId,
        outboundPhoneNumber: runtime.outboundPhoneNumber,
      });

      if (res.success && res.config) {
        setStandaloneRuntime(res.config);
        const savedSeq = normalizeLiveChatSequenceConfig(
          res.config.sequenceConfig,
          res.config.delaySeconds
        );
        setLocalConfig(savedSeq);
        setHasLocalChanges(false);
        onExternalDelaySynced?.(savedSeq.interactedDelaySeconds);
        toast.success(
          `Saved static sequence (${savedSeq.firstMessage.delaySeconds}s -> ${savedSeq.secondMessage.delaySeconds}s -> ${savedSeq.thirdMessage.delaySeconds}s) & ${savedSeq.interactedDelaySeconds}s interacted reply delay!`
        );
      } else {
        toast.error(res.error || 'Failed to save static messages & delays');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error saving static messages & delays');
    } finally {
      setIsSavingStandalone(false);
    }
  };

  const cardBg = isDark
    ? 'bg-slate-900/80 border-slate-800/80 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subBoxBg = isDark
    ? 'bg-slate-800/40 border-slate-700/60'
    : 'bg-slate-50 border-slate-200/90';
  const inputCls = isDark
    ? 'bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500'
    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const headingText = isDark ? 'text-white' : 'text-slate-900';
  const borderColor = isDark ? 'border-slate-800' : 'border-slate-200';

  return (
    <section className={`rounded-3xl border p-6 sm:p-7 shadow-xl space-y-6 ${cardBg}`}>
      {/* Header */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b ${borderColor}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className={`text-base font-black ${headingText}`}>
              Static Onboarding Sequence &amp; Response Delays
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Configure static visitor messages (before reply) and interacted AI response delay. Supports{' '}
              <code className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-500 font-mono text-[11px]">
                {'{advisorName}'}
              </code>{' '}
              ({advisorName}).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isSavingStandalone || isLoadingStandalone}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults (0s / 40s / 4s / 20s)</span>
          </button>

          {mode === 'standalone' && (
            <button
              type="button"
              onClick={handleSaveStandalone}
              disabled={isSavingStandalone || isLoadingStandalone}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSavingStandalone ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{hasLocalChanges ? 'Save Changes' : 'Save Sequence'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Part A: New Visitor Un-Replied Static Sequence (0s -> 40s -> 4s) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            New Visitor Static Messages (Stopped Immediately Once Visitor Replies)
          </span>
          <span className={`text-[11px] font-mono ${mutedText}`}>
            Flow: {activeConfig.firstMessage.delaySeconds}s → +{activeConfig.secondMessage.delaySeconds}s → +{activeConfig.thirdMessage.delaySeconds}s
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {STEP_META.map(({ key, badge, title, timingHint }) => {
            const step = activeConfig[key];
            return (
              <div
                key={key}
                className={`p-4 rounded-2xl border space-y-3 flex flex-col justify-between ${subBoxBg} ${
                  !step.enabled ? 'opacity-65' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                      {badge}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={step.enabled}
                        onChange={(e) => updateStepField(key, 'enabled', e.target.checked)}
                        className="w-3.5 h-3.5 rounded accent-amber-500"
                      />
                      <span className={mutedText}>{step.enabled ? 'Enabled' : 'Disabled'}</span>
                    </label>
                  </div>

                  <div>
                    <h3 className={`text-xs font-extrabold ${headingText}`}>{title}</h3>
                    <p className={`text-[10px] mt-0.5 ${mutedText}`}>{timingHint}</p>
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                      Delay (Seconds)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={600}
                        disabled={!step.enabled}
                        value={step.delaySeconds}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          updateStepField(
                            key,
                            'delaySeconds',
                            Number.isNaN(parsed) ? 0 : Math.min(Math.max(parsed, 0), 600)
                          );
                        }}
                        className={`w-24 px-3 py-1.5 rounded-xl border font-mono text-xs font-bold focus:outline-none ${inputCls}`}
                      />
                      <span className={`text-[11px] font-mono ${mutedText}`}>
                        {step.delaySeconds === 0 ? 'Instant (0s)' : `${step.delaySeconds}s wait`}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                      Message Text
                    </label>
                    <textarea
                      rows={3}
                      disabled={!step.enabled}
                      value={step.text}
                      onChange={(e) => updateStepField(key, 'text', e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs leading-relaxed focus:outline-none resize-none ${inputCls}`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
                    Quick-Reply Option Pills (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    disabled={!step.enabled}
                    value={optionsTextMap[key]}
                    placeholder="e.g. Published Author, First-Time Author"
                    onChange={(e) => {
                      const rawVal = e.target.value;
                      setOptionsTextMap((prev) => ({ ...prev, [key]: rawVal }));
                      updateStepField(key, 'options', parseOptionsInput(rawVal));
                    }}
                    className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${inputCls}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Part B: Interacted Visitor Reply Delay & Post-Interaction Check-In */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
        {/* Interacted Delay (Default 20s) */}
        <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <label className={`text-xs font-extrabold flex items-center gap-1.5 ${headingText}`}>
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                Interacted Visitor Reply Delay (After User Replies)
              </label>
              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                AI response pacing once the visitor sends a message or clicks an option (Default: 20s).
              </p>
            </div>
            <span className="font-mono text-xs font-extrabold text-amber-500 bg-amber-500/15 px-2.5 py-1 rounded-lg border border-amber-500/30 shrink-0">
              {activeConfig.interactedDelaySeconds}s
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={60}
            step={1}
            value={Math.min(activeConfig.interactedDelaySeconds, 60)}
            onChange={(e) =>
              commitChange({
                ...activeConfig,
                interactedDelaySeconds: parseInt(e.target.value, 10) || 0,
              })
            }
            className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
          />

          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
            <span>0s (Instant)</span>
            <span className="text-amber-500 font-bold">20s (Default)</span>
            <span>60s</span>
          </div>
        </div>

        {/* Post-Interaction Silence Check-In */}
        <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <label className={`text-xs font-extrabold flex items-center gap-1.5 ${headingText}`}>
                <Timer className="w-3.5 h-3.5 text-emerald-500" />
                Post-Interaction Silence Check-In
              </label>
              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                Follow-up prompt if visitor stops replying later during an active conversation.
              </p>
            </div>
            <span className="font-mono text-xs font-extrabold text-emerald-500 bg-emerald-500/15 px-2.5 py-1 rounded-lg border border-emerald-500/30 shrink-0">
              {activeConfig.postInteractionInactivitySeconds}s
            </span>
          </div>

          <input
            type="range"
            min={30}
            max={300}
            step={15}
            value={activeConfig.postInteractionInactivitySeconds}
            onChange={(e) =>
              commitChange({
                ...activeConfig,
                postInteractionInactivitySeconds: parseInt(e.target.value, 10) || 120,
              })
            }
            className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500"
          />

          <div>
            <label className={`block text-[11px] font-bold mb-1 ${mutedText}`}>
              Silence Check-In Message
            </label>
            <input
              type="text"
              value={activeConfig.postInteractionCheckInText}
              onChange={(e) =>
                commitChange({
                  ...activeConfig,
                  postInteractionCheckInText: e.target.value,
                })
              }
              className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none ${inputCls}`}
            />
          </div>

          <MaxCheckInsField
            value={activeConfig.maxSilenceCheckIns}
            onChange={(maxSilenceCheckIns) => commitChange({ ...activeConfig, maxSilenceCheckIns })}
            inputCls={inputCls}
            mutedText={mutedText}
          />

          <p className={`text-[10px] flex items-center gap-1 ${mutedText}`}>
            <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
            Suppressed automatically after call booking or polite sign-off.
          </p>
        </div>
      </div>
    </section>
  );
}

