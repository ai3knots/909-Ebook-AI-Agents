'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { StickyNote, Plus, Trash2, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { addLeadHumanNote, deleteLeadHumanNote } from '@/actions/lead.actions';

export interface HumanNoteItem {
  _id: string;
  content: string;
  authorName?: string;
  createdAt: string;
}

interface LeadHumanNotesProps {
  leadId: string;
  initialNotes: HumanNoteItem[];
}

export default function LeadHumanNotes({ leadId, initialNotes }: LeadHumanNotesProps) {
  const router = useRouter();
  const [notes, setNotes] = useState<HumanNoteItem[]>(initialNotes || []);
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
      const res = await addLeadHumanNote(leadId, trimmed, 'Consultant');
      if (!res.success || !res.notes) {
        throw new Error((!res.success ? res.error : undefined) || 'Failed to add note');
      }
      setNotes(res.notes);
      setNoteInput('');
      toast.success('Note added');
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save note');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!noteId || deletingId) return;
    setDeletingId(noteId);
    try {
      const res = await deleteLeadHumanNote(leadId, noteId);
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete note');
      }
      setNotes((prev) => prev.filter((n) => n._id !== noteId));
      toast.success('Note removed');
    } catch (err: any) {
      toast.error(err?.message || 'Could not remove note');
    } finally {
      setDeletingId(null);
    }
  };

  const sortedNotes = [...notes].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return (
    <div className="mt-6 pt-5 border-t border-slate-100">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <StickyNote size={15} className="text-amber-600" />
          <p className="text-[0.8rem] font-bold text-slate-700">Human Notes</p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
          {notes.length}
        </span>
      </div>

      {/* Add Note Form */}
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
          placeholder="Add an internal human note about this lead..."
          rows={3}
          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[0.85rem] text-slate-800 placeholder:text-slate-400 focus:border-amber-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-400/20 resize-y"
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Press Ctrl+Enter to save</span>
          <button
            type="submit"
            disabled={!noteInput.trim() || isSaving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
          >
            {isSaving ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Plus size={13} />
            )}
            <span>Add Note</span>
          </button>
        </div>
      </form>

      {/* Notes List */}
      {sortedNotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-3 text-center text-xs text-slate-400">
          No human notes added yet.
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
                className="group relative rounded-xl border border-amber-200/70 bg-amber-50/40 p-3 text-[0.83rem] text-slate-700"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold text-amber-800">
                    {note.authorName || 'Consultant'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">{formattedDate}</span>
                    {note._id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note._id)}
                        disabled={deletingId === note._id}
                        title="Delete note"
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
    </div>
  );
}

