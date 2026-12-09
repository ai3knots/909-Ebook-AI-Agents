'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Check, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { updateLeadEmailAction } from '@/actions/lead.actions';

interface LeadEmailEditorProps {
  leadId: string;
  initialEmail: string;
}

export default function LeadEmailEditor({ leadId, initialEmail }: LeadEmailEditorProps) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail || '');
  const [draftEmail, setDraftEmail] = useState(initialEmail || '');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEmail(initialEmail || '');
    if (!editing) {
      setDraftEmail(initialEmail || '');
    }
  }, [initialEmail, editing]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;

    setSaving(true);
    try {
      const res = await updateLeadEmailAction(leadId, draftEmail);
      if (!res.success) {
        toast.error(res.error || 'Failed to update email.');
        return;
      }
      setEmail(res.email || '');
      setDraftEmail(res.email || '');
      setEditing(false);
      toast.success(res.email ? 'Lead email updated' : 'Lead email cleared');
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Error updating email');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form onSubmit={handleSave} className="flex items-center gap-1.5 mt-0.5">
        <input
          type="email"
          value={draftEmail}
          onChange={(e) => setDraftEmail(e.target.value)}
          placeholder="author@example.com"
          autoFocus
          className="w-full min-w-0 text-xs font-medium px-2.5 py-1 bg-white border border-amber-400 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
        <button
          type="submit"
          disabled={saving}
          title="Save email"
          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
        </button>
        <button
          type="button"
          onClick={() => {
            setDraftEmail(email);
            setEditing(false);
          }}
          disabled={saving}
          title="Cancel"
          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 shrink-0 cursor-pointer"
        >
          <X size={13} />
        </button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-2 min-w-0">
      <p className="text-[0.9rem] font-medium text-slate-700 truncate">{email || '-'}</p>
      <button
        type="button"
        onClick={() => {
          setDraftEmail(email);
          setEditing(true);
        }}
        title="Edit lead email"
        className="p-1 rounded-md text-slate-400 hover:text-amber-700 hover:bg-amber-50 transition-colors shrink-0 cursor-pointer"
      >
        <Pencil size={13} />
      </button>
    </div>
  );
}

