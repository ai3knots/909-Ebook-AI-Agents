'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Bot, Plus, Trash2, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { addLeadAgentNote, deleteLeadAgentNote } from '@/actions/lead.actions';

export interface AgentNoteItem {
  _id: string;
  content: string;
  authorName?: string;
  createdAt: string;
}

interface LeadAgentNotesProps {
  leadId: string;
  initialNotes: AgentNoteItem[];
}

export default function LeadAgentNotes({ leadId, initialNotes }: LeadAgentNotesProps) {
  const router = useRouter();
  const [notes, setNotes] = useState<AgentNoteItem[]>(initialNotes || []);
  const [noteInput, setNoteInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setNotes(initialNotes || []);
  }, [initialNotes]);

  const handleAddNote = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed || isSaving) return;

    setIsSaving(true);
    try {
      const res = await addLeadAgentNote(leadId, trimmed, 'Human Consultant');
      if (!res.success || !res.notes) {
        throw new Error((!res.success ? res.error : undefined) || 'Failed to add instruction');
      }
      setNotes(res.notes);
      setNoteInput('');
      toast.success('Agent instruction saved & synced');
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save instruction');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!noteId || deletingId) return;
    setDeletingId(noteId);
    try {
      const res = await deleteLeadAgentNote(leadId, noteId);
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete instruction');
      }
      setNotes((prev) => prev.filter((n) => n._id !== noteId));
      toast.success('Instruction removed');
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove instruction');
    } finally {
      setDeletingId(null);
    }
  };

  const sortedNotes = [...notes].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <div className="mt-6 pt-5 border-t border-slate-100">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2">
          <Bot size={15} className="text-indigo-600" />
          <p className="text-[0.8rem] font-bold text-slate-700">Notes to Agent</p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 text-[11px] font-bold">
          {notes.length}
        </span>
      </div>
      <p className="text-[11px] text-slate-500 mb-3 leading-snug">
        Instruct the AI agent about offline human calls, pricing agreements, or context changes for any inbound, outbound, or chat interaction.
      </p>

      {/* Add Instruction Form */}
      <form onSubmit={handleAddNote} className="space-y-2 mb-4">
        <textarea
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleAddNote();
            }
          }}
          placeholder="e.g. Spoke with author by phone — agreed on $599 starter plan. Do not re-pitch pricing..."
          rows={3}
          className="w-full rounded-xl border border-indigo-200/80 bg-indigo-50/30 px-3.5 py-2.5 text-[0.85rem] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400/20 resize-y"
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Press Ctrl+Enter to save</span>
          <button
            type="submit"
            disabled={!noteInput.trim() || isSaving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
          >
            {isSaving ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Plus size={13} />
            )}
            <span>Send to Agent</span>
          </button>
        </div>
      </form>

      {/* Saved Instructions List */}
      {sortedNotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3 text-center text-xs text-slate-400">
          No active instructions sent to agent.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {sortedNotes.map((note) => {
            const formattedDate = note.createdAt
              ? new Date(note.createdAt).toLocaleString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';
            return (
              <div
                key={note._id}
                className="group relative rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-3 text-[0.83rem] text-slate-700"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold text-indigo-800">
                    {note.authorName || 'Human Consultant'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{formattedDate}</span>
                    {note._id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note._id)}
                        disabled={deletingId === note._id}
                        title="Remove agent instruction"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-rose-600 transition-opacity cursor-pointer"
                      >
                        {deletingId === note._id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-slate-700">
                  {note.content}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Connected Agent Context Footer */}
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2 text-[11px] font-semibold text-indigo-700">
        <Sparkles size={13} className="shrink-0 text-indigo-500" />
        <span>
          Auto-synced to Agent Context: Inbound Calls • Outbound Calls • Scheduled Callbacks • Live Chat
        </span>
      </div>
    </div>
  );
}

