'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquare, RotateCcw, Save, Loader2, Clock, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG,
  LiveChatSequenceConfig,
  normalizeLiveChatSequenceConfig,
} from '@/lib/liveChatSequenceConfig';
import { getNewLiveChatRuntimeConfig, saveLiveChatSequenceAction } from '@/actions/newLiveChatHub.actions';
import MaxCheckInsField from './MaxCheckInsField';
import FollowUpStepsEditor from './followUps/FollowUpStepsEditor';
import OpeningMessageField from './followUps/OpeningMessageField';
import { getCardStyles } from './followUps/cardStyles';

interface StaticMessagesAndDelaySettingsCardProps {
  value?: LiveChatSequenceConfig;
  onChange?: (next: LiveChatSequenceConfig) => void;
  theme?: 'dark' | 'light';
  /** embedded: the parent form saves. standalone: loads and saves the sequence itself. */
  mode?: 'embedded' | 'standalone';
  advisorName?: string;
  externalInteractedDelay?: number;
  onExternalDelaySynced?: (delaySeconds: number) => void;
}

/** Opening bubble, pre- and post-interaction follow-up lists, interacted delay and cap. */
export default function StaticMessagesAndDelaySettingsCard({
  value,
  onChange,
  theme = 'dark',
  mode = 'embedded',
  advisorName = 'Michael',
  externalInteractedDelay,
  onExternalDelaySynced,
}: StaticMessagesAndDelaySettingsCardProps) {
  const styles = getCardStyles(theme);
  const [localConfig, setLocalConfig] = useState<LiveChatSequenceConfig>(normalizeLiveChatSequenceConfig(value));
  const [isLoading, setIsLoading] = useState(mode === 'standalone');
  const [isSaving, setIsSaving] = useState(false);
  const [hasLocalChanges, setHasLocalChanges] = useState(false);
  // Bumped on reset/load so step rows drop their local drafts.
  const [revision, setRevision] = useState(0);

  const activeConfig = mode === 'embedded' && value ? value : localConfig;

  useEffect(() => {
    if (mode !== 'standalone') return;
    let mounted = true;
    getNewLiveChatRuntimeConfig()
      .then((runtime) => {
        if (!mounted || !runtime) return;
        setLocalConfig(normalizeLiveChatSequenceConfig(runtime.sequenceConfig, runtime.delaySeconds));
        setRevision((r) => r + 1);
        setHasLocalChanges(false);
      })
      .catch(() => toast.error('Could not load the chat follow-ups.'))
      .finally(() => mounted && setIsLoading(false));
    return () => {
      mounted = false;
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'standalone' || typeof externalInteractedDelay !== 'number') return;
    setLocalConfig((prev) =>
      prev.interactedDelaySeconds === externalInteractedDelay ? prev : { ...prev, interactedDelaySeconds: externalInteractedDelay }
    );
  }, [mode, externalInteractedDelay]);

  const commitChange = (next: LiveChatSequenceConfig) => {
    setLocalConfig(next);
    setHasLocalChanges(true);
    onChange?.(next);
  };

  const handleResetDefaults = () => {
    commitChange(normalizeLiveChatSequenceConfig(DEFAULT_LIVE_CHAT_SEQUENCE_CONFIG));
    setRevision((r) => r + 1);
    toast('Opening and follow-ups reset to the defaults. Save to keep them.', { icon: '🔄' });
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await saveLiveChatSequenceAction(activeConfig);
      if (!res.success || !('sequence' in res)) {
        toast.error(('error' in res && res.error) || 'Failed to save the follow-ups.');
        return;
      }
      setLocalConfig(res.sequence);
      setRevision((r) => r + 1);
      setHasLocalChanges(false);
      onExternalDelaySynced?.(res.sequence.interactedDelaySeconds);
      toast.success('Follow-ups saved. Open chats pick them up within a few seconds.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error saving the follow-ups.');
    } finally {
      setIsSaving(false);
    }
  };

  const { cardBg, subBoxBg, mutedText, headingText, borderColor, ghostButton } = styles;
  const isBusy = isSaving || isLoading;

  return (
    <section className={`rounded-3xl border p-6 sm:p-7 shadow-xl space-y-6 ${cardBg}`}>
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b ${borderColor}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className={`text-base font-black ${headingText}`}>Chat Opening &amp; Follow-ups</h2>
            <p className={`text-xs ${mutedText}`}>
              Messages sent while the visitor is quiet. Use{' '}
              <code className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-500 font-mono text-[11px]">{'{advisorName}'}</code>{' '}
              for {advisorName}. Each step waits while the visitor is typing.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isBusy}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${ghostButton}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to defaults</span>
          </button>
          {mode === 'standalone' && (
            <button
              type="button"
              onClick={handleSave}
              disabled={isBusy || !hasLocalChanges}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{hasLocalChanges ? 'Save changes' : 'Saved'}</span>
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className={`flex items-center gap-2 text-xs ${mutedText}`}>
          <Loader2 className="w-4 h-4 animate-spin" /> Loading follow-ups…
        </div>
      ) : (
        <div key={revision} className="space-y-7">
          <OpeningMessageField
            value={activeConfig.firstMessage}
            styles={styles}
            onChange={(firstMessage) => commitChange({ ...activeConfig, firstMessage })}
          />

          <FollowUpStepsEditor
            list="pre"
            title="Before the visitor replies"
            description="Sent one after another after the greeting. They stop as soon as the visitor replies."
            steps={activeConfig.preInteraction}
            styles={styles}
            onChange={(preInteraction) => commitChange({ ...activeConfig, preInteraction })}
          />

          <FollowUpStepsEditor
            list="post"
            title="After the visitor replied, then went quiet"
            description="Step 1 goes after this many seconds of silence, the rest one after another. A new reply starts again from step 1."
            steps={activeConfig.postInteraction}
            styles={styles}
            onChange={(postInteraction) => commitChange({ ...activeConfig, postInteraction })}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg}`}>
              <div className="flex items-center justify-between gap-2">
                <label className={`text-xs font-extrabold flex items-center gap-1.5 ${headingText}`}>
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  AI reply delay after the visitor writes
                </label>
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
                onChange={(e) => commitChange({ ...activeConfig, interactedDelaySeconds: parseInt(e.target.value, 10) || 0 })}
                className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
              />
            </div>

            <div className={`p-4 rounded-2xl border space-y-3 ${subBoxBg}`}>
              <MaxCheckInsField
                value={activeConfig.maxSilenceCheckIns}
                onChange={(maxSilenceCheckIns) => commitChange({ ...activeConfig, maxSilenceCheckIns })}
                inputCls={styles.inputCls}
                mutedText={mutedText}
              />
              <p className={`text-[10px] flex items-center gap-1 ${mutedText}`}>
                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                Stops on its own after a human takes over or the chat is wrapped up.
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
