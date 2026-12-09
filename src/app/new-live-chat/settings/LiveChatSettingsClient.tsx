'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Sparkles,
  Clock,
  PhoneCall,
  Sliders,
  Save,
  Loader2,
  ShieldAlert,
  UserCheck,
  RotateCcw,
  Zap,
  Check,
} from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';
import {
  NewLiveChatRuntimeConfig,
  saveNewLiveChatRuntimeConfigAction,
} from '@/actions/newLiveChatHub.actions';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  normalizeLiveChatSequenceConfig,
} from '@/lib/liveChatSequenceConfig';
import {
  LIVE_CHAT_ADVISOR,
  resolveLiveChatAdvisorName,
} from '@/lib/liveChatAdvisorConfig';
import StaticMessagesAndDelaySettingsCard from '@/components/live-chat/StaticMessagesAndDelaySettingsCard';

const PRESET_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite (Recommended)',
    desc: 'Ultra-fast sub-second generation, lowest token cost, ideal for high-volume conversational live chat.',
    badge: 'Fastest',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    desc: 'High-speed balanced model with deeper consultative reasoning and objection handling.',
    badge: 'Balanced',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    desc: 'Maximum reasoning and complex multi-turn publishing roadmaps (slightly higher latency).',
    badge: 'Deep Reasoning',
  },
];

interface LiveChatSettingsClientProps {
  initialConfig: NewLiveChatRuntimeConfig;
}

export default function LiveChatSettingsClient({ initialConfig }: LiveChatSettingsClientProps) {
  const router = useRouter();
  const initialSequence = normalizeLiveChatSequenceConfig(
    initialConfig.sequenceConfig,
    initialConfig.delaySeconds
  );
  const [configDraft, setConfigDraft] = useState<NewLiveChatRuntimeConfig>({
    ...initialConfig,
    delaySeconds: initialSequence.interactedDelaySeconds,
    inactivitySeconds: initialSequence.postInteractionInactivitySeconds,
    sequenceConfig: initialSequence,
  });
  const [customModelMode, setCustomModelMode] = useState<boolean>(
    !PRESET_MODELS.some((m) => m.id === initialConfig.model)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const updateField = <K extends keyof NewLiveChatRuntimeConfig>(
    field: K,
    value: NewLiveChatRuntimeConfig[K]
  ) => {
    setConfigDraft((prev) => ({ ...prev, [field]: value }));
    setHasChanges(true);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!configDraft.model.trim()) {
      toast.error('Please enter or select a valid AI model.');
      return;
    }

    setIsSaving(true);
    try {
      const normalizedSequence = normalizeLiveChatSequenceConfig(
        configDraft.sequenceConfig,
        configDraft.delaySeconds
      );
      const res = await saveNewLiveChatRuntimeConfigAction({
        model: configDraft.model.trim(),
        delayEnabled: configDraft.delayEnabled,
        delaySeconds: normalizedSequence.interactedDelaySeconds,
        typingSpeedCps: configDraft.typingSpeedCps,
        bubbleDelaySeconds: configDraft.bubbleDelaySeconds,
        preTypingDelaySeconds: configDraft.preTypingDelaySeconds ?? 1.5,
        inactivitySeconds: normalizedSequence.postInteractionInactivitySeconds,
        sequenceConfig: normalizedSequence,
        advisorPersona: LIVE_CHAT_ADVISOR.persona,
        advisorName: resolveLiveChatAdvisorName(configDraft.advisorName),
        advisorEmail: configDraft.advisorEmail?.trim(),
        ccEmail: configDraft.ccEmail?.trim(),
        voiceAgentId: configDraft.voiceAgentId,
        voiceAgentName: configDraft.voiceAgentName,
        outboundPhoneNumberId: configDraft.outboundPhoneNumberId,
        outboundPhoneNumber: configDraft.outboundPhoneNumber,
      });

      if (res.success && res.config) {
        setConfigDraft(res.config);
        setHasChanges(false);
        toast.success(
          `Configuration saved! Interacted reply delay: ${res.config.delaySeconds}s • Sequence: ${normalizedSequence.firstMessage.delaySeconds}s -> ${normalizedSequence.secondMessage.delaySeconds}s -> ${normalizedSequence.thirdMessage.delaySeconds}s`
        );
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to save configuration.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error saving configuration.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefaults = () => {
    const defaultSeq = normalizeLiveChatSequenceConfig(DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG);
    setConfigDraft({
      ...configDraft,
      model: 'gemini-3.5-flash-lite',
      delayEnabled: true,
      delaySeconds: defaultSeq.interactedDelaySeconds,
      typingSpeedCps: 30,
      bubbleDelaySeconds: 1.5,
      preTypingDelaySeconds: 1.5,
      inactivitySeconds: defaultSeq.postInteractionInactivitySeconds,
      sequenceConfig: defaultSeq,
      advisorPersona: LIVE_CHAT_ADVISOR.persona,
      advisorName: LIVE_CHAT_ADVISOR.name,
    });
    setCustomModelMode(false);
    setHasChanges(true);
    toast('Settings reset to defaults (0s -> 40s -> 4s, Interacted 20s). Click Save to apply.', { icon: '🔄' });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
      <Toaster position="top-right" />

      {/* Top Breadcrumb & Action Bar */}
      <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-8 py-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/new-live-chat"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/80 transition-colors flex items-center gap-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Hub</span>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black tracking-tight text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-amber-500" />
                  Live Chat Engine & Telephony Settings
                </h1>
                {hasChanges && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                    Unsaved Changes
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Manage AI reasoning model, natural human-like typing delays, 2-minute inactivity timers, and ElevenLabs telephony.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetToDefaults}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>

            <button
              type="button"
              onClick={() => handleSave()}
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Settings Form Body */}
      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        {/* ==================== CARD 1: AI MODEL & INTELLIGENCE ==================== */}
        <section className="bg-slate-900/80 rounded-3xl border border-slate-800/80 p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-800">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">AI Language Model & Engine</h2>
              <p className="text-xs text-slate-400">
                Select the Google Gemini model powering real-time chat evaluation, discovery pacing, and contact capture.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PRESET_MODELS.map((m) => {
              const selected = !customModelMode && configDraft.model === m.id;
              return (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => {
                    setCustomModelMode(false);
                    updateField('model', m.id);
                  }}
                  className={`p-4 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between ${selected
                    ? 'bg-amber-500/10 border-amber-500/80 shadow-md shadow-amber-500/10 ring-1 ring-amber-500/50'
                    : 'bg-slate-800/50 hover:bg-slate-800 border-slate-700/60 hover:border-slate-600'
                    }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-white">{m.label}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-semibold text-amber-400">
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{m.desc}</p>
                  </div>
                  <div className="mt-3 flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                    <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${selected ? 'border-amber-500 bg-amber-500' : 'border-slate-600'}`}>
                      {selected && <Check className="w-2.5 h-2.5 text-slate-950 font-bold" />}
                    </div>
                    <span className="truncate">{m.id}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-300">
              <input
                type="checkbox"
                checked={customModelMode}
                onChange={(e) => {
                  setCustomModelMode(e.target.checked);
                  setHasChanges(true);
                }}
                className="w-4 h-4 rounded border-slate-700 bg-slate-800 text-amber-500 focus:ring-amber-500/40"
              />
              <span>Specify Custom AI Model ID</span>
            </label>
            {customModelMode && (
              <div className="mt-2">
                <input
                  type="text"
                  value={configDraft.model}
                  onChange={(e) => updateField('model', e.target.value)}
                  placeholder="e.g. gemini-1.5-pro-latest, gpt-4o, claude-3-5-sonnet"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
            )}
          </div>
        </section>

        {/* ==================== CARD 2: NATURAL HUMAN TYPING DELAYS & PACING ==================== */}
        <section className="bg-slate-900/80 rounded-3xl border border-slate-800/80 p-6 sm:p-7 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">Natural Typing Simulation & Timing Pacing</h2>
                <p className="text-xs text-slate-400">
                  Mimic genuine human advisor behavior with reading pauses, organic typing speed, and staggered multi-bubbles.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={configDraft.delayEnabled}
                onChange={(e) => updateField('delayEnabled', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              <span className="ml-2.5 text-xs font-bold text-slate-300">
                {configDraft.delayEnabled ? 'Delays Active' : 'Instant (Disabled)'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* NEW FEATURE: Pre-Typing Reading Delay */}
            <div className="p-4 rounded-2xl bg-slate-800/40 border border-amber-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    Pre-Typing Reading Delay (Before Typing Indicator)
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Quiet pause right after author sends a message before Alex starts typing.
                  </p>
                </div>
                <span className="font-mono text-xs font-extrabold text-amber-400 bg-amber-500/20 px-2 py-0.5 rounded-lg border border-amber-500/30">
                  {configDraft.preTypingDelaySeconds ?? 1.5}s
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.5"
                disabled={!configDraft.delayEnabled}
                value={configDraft.preTypingDelaySeconds ?? 1.5}
                onChange={(e) => updateField('preTypingDelaySeconds', parseFloat(e.target.value))}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500 disabled:opacity-40"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>0s (Instant)</span>
                <span>1.5s (Recommended)</span>
                <span>5.0s</span>
              </div>
            </div>

            {/* Typing Speed (Characters Per Second) */}
            <div className="p-4 rounded-2xl bg-slate-800/40 border border-slate-700/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-slate-200">Typing Speed (Chars / Second)</label>
                  <p className="text-[11px] text-slate-400">
                    Calculates typing duration based on response length.
                  </p>
                </div>
                <span className="font-mono text-xs font-extrabold text-white bg-slate-700 px-2 py-0.5 rounded-lg">
                  {configDraft.typingSpeedCps || 30} CPS
                </span>
              </div>
              <input
                type="range"
                min="10"
                max="80"
                step="5"
                disabled={!configDraft.delayEnabled}
                value={configDraft.typingSpeedCps || 30}
                onChange={(e) => updateField('typingSpeedCps', parseInt(e.target.value, 10))}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500 disabled:opacity-40"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>10 CPS (Slow)</span>
                <span>30 CPS (Natural)</span>
                <span>80 CPS (Fast)</span>
              </div>
            </div>

            {/* Multi-Bubble Gap Delay */}
            <div className="p-4 rounded-2xl bg-slate-800/40 border border-slate-700/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-slate-200">Multi-Bubble Pacing Gap</label>
                  <p className="text-[11px] text-slate-400">
                    Pause between consecutive split message bubbles.
                  </p>
                </div>
                <span className="font-mono text-xs font-extrabold text-white bg-slate-700 px-2 py-0.5 rounded-lg">
                  {configDraft.bubbleDelaySeconds || 1.5}s
                </span>
              </div>
              <input
                type="range"
                min="0.5"
                max="5"
                step="0.5"
                disabled={!configDraft.delayEnabled}
                value={configDraft.bubbleDelaySeconds || 1.5}
                onChange={(e) => updateField('bubbleDelaySeconds', parseFloat(e.target.value))}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500 disabled:opacity-40"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>0.5s</span>
                <span>1.5s (Recommended)</span>
                <span>5.0s</span>
              </div>
            </div>

            {/* Interacted Visitor Response Delay */}
            <div className="p-4 rounded-2xl bg-slate-800/40 border border-slate-700/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-slate-200">Interacted Reply Delay</label>
                  <p className="text-[11px] text-slate-400">
                    Response delay applied once the visitor interacts (Default: 20s).
                  </p>
                </div>
                <span className="font-mono text-xs font-extrabold text-white bg-slate-700 px-2 py-0.5 rounded-lg">
                  {configDraft.sequenceConfig?.interactedDelaySeconds ?? configDraft.delaySeconds}s
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="60"
                step="1"
                disabled={!configDraft.delayEnabled}
                value={Math.min(
                  configDraft.sequenceConfig?.interactedDelaySeconds ?? configDraft.delaySeconds,
                  60
                )}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10) || 0;
                  setConfigDraft((prev) => ({
                    ...prev,
                    delaySeconds: val,
                    sequenceConfig: {
                      ...normalizeLiveChatSequenceConfig(prev.sequenceConfig, val),
                      interactedDelaySeconds: val,
                    },
                  }));
                  setHasChanges(true);
                }}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500 disabled:opacity-40"
              />
              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>0s (Instant)</span>
                <span>20s (Default)</span>
                <span>60s</span>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== CARD 3: STATIC WELCOME SEQUENCE & INACTIVITY RULES ==================== */}
        <StaticMessagesAndDelaySettingsCard
          mode="embedded"
          theme="dark"
          advisorName={configDraft.advisorName || 'Alex'}
          value={configDraft.sequenceConfig || DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG}
          onChange={(nextSeq) => {
            setConfigDraft((prev) => ({
              ...prev,
              delaySeconds: nextSeq.interactedDelaySeconds,
              inactivitySeconds: nextSeq.postInteractionInactivitySeconds,
              sequenceConfig: nextSeq,
            }));
            setHasChanges(true);
          }}
        />

        {/* ==================== CARD 4: ADVISOR PERSONA & BRANDING ==================== */}
        <section className="bg-slate-900/80 rounded-3xl border border-slate-800/80 p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-800">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">Advisor Persona & Brand Identity</h2>
              <p className="text-xs text-slate-400">
                Choose the public personality, avatar, and display name presented in the live chat widget.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div className="p-4 rounded-2xl border text-left flex items-center gap-3 bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/40">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-blue-400 shrink-0 bg-slate-800">
                <img
                  src={LIVE_CHAT_ADVISOR.avatarUrl}
                  alt={LIVE_CHAT_ADVISOR.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm text-white">{LIVE_CHAT_ADVISOR.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-bold">
                    {LIVE_CHAT_ADVISOR.roleTitle}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                    Active Live Chat Persona
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Concise, warm publishing advisor at {LIVE_CHAT_ADVISOR.companyName}. Defaults to 1–2 sentence text pacing.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Display Name</label>
              <input
                type="text"
                value={configDraft.advisorName || ''}
                onChange={(e) => updateField('advisorName', e.target.value)}
                placeholder="Alex"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Company / Organization</label>
              <input
                type="text"
                disabled
                value="Marketing And Publishing House LLC"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/50 text-slate-400 text-xs font-semibold cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Sender / Direct Advisor Email (Database, .env fallback)
              </label>
              <input
                type="email"
                value={configDraft.advisorEmail || ''}
                onChange={(e) => updateField('advisorEmail', e.target.value)}
                placeholder="Configured via Database or .env (Email / SMTP_USER)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Default CC Email (Database, .env CC_EMAIL fallback)
              </label>
              <input
                type="email"
                value={configDraft.ccEmail || ''}
                onChange={(e) => updateField('ccEmail', e.target.value)}
                placeholder="Configured via Database or .env (CC_EMAIL)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs font-semibold focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </section>

        {/* ==================== CARD 5: OUTBOUND VOICE TELEPHONY (ELEVENLABS) ==================== */}
        <section className="bg-slate-900/80 rounded-3xl border border-slate-800/80 p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-800">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <PhoneCall className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">Outbound Voice Telephony (ElevenLabs)</h2>
              <p className="text-xs text-slate-400">
                Choose the ElevenLabs conversational voice agent and caller ID used for instant connects and scheduled calls.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Voice Agent Persona */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Voice Agent Persona</label>
              <select
                value={configDraft.voiceAgentId || ''}
                onChange={(e) => {
                  const sel = configDraft.availableAgents?.find((a) => a.agent_id === e.target.value);
                  updateField('voiceAgentId', e.target.value);
                  if (sel?.name) updateField('voiceAgentName', sel.name);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                {configDraft.availableAgents && configDraft.availableAgents.length > 0 ? (
                  configDraft.availableAgents.map((a) => (
                    <option key={a.agent_id} value={a.agent_id}>
                      {a.name} ({a.agent_id.slice(-6)})
                    </option>
                  ))
                ) : (
                  <option value={configDraft.voiceAgentId || ''}>
                    {configDraft.voiceAgentName || 'Default Voice Agent'}
                  </option>
                )}
              </select>
            </div>

            {/* Outbound Phone / Caller ID */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Outbound Caller ID</label>
              <select
                value={configDraft.outboundPhoneNumberId || ''}
                onChange={(e) => {
                  const sel = configDraft.availablePhoneNumbers?.find((p) => p.phone_number_id === e.target.value);
                  updateField('outboundPhoneNumberId', e.target.value);
                  if (sel?.phone_number) updateField('outboundPhoneNumber', sel.phone_number);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                {configDraft.availablePhoneNumbers && configDraft.availablePhoneNumbers.length > 0 ? (
                  configDraft.availablePhoneNumbers.map((p) => (
                    <option key={p.phone_number_id} value={p.phone_number_id}>
                      {p.phone_number} {p.label ? `(${p.label})` : ''}
                    </option>
                  ))
                ) : (
                  <option value={configDraft.outboundPhoneNumberId || ''}>
                    {configDraft.outboundPhoneNumber || '+1 972 430 9144'}
                  </option>
                )}
              </select>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-800/30 border border-indigo-500/20 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <span className="font-bold text-slate-200">Active Telephony Anti-Fraud Protection:</span>
              <p className="text-[11px] text-slate-400">
                Outbound voice calls are strictly rate-limited to <strong>1 call per 15 minutes per session</strong> and <strong>max 5 calls per hour per IP</strong>. Strictly restricted to valid US &amp; Canadian (+1) lines with premium rate numbers (1-900, 976, etc.) blocked.
              </p>
            </div>
          </div>
        </section>

        {/* Bottom Save Bar */}
        <div className="flex justify-end items-center gap-3 pt-4">
          <Link
            href="/new-live-chat"
            className="px-5 py-2.5 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-semibold transition-colors"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={() => handleSave()}
            disabled={isSaving}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </main>
    </div>
  );
}

