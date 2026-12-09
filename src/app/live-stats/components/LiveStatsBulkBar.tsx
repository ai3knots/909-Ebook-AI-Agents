'use client';

import React from 'react';
import { Trash2 } from 'lucide-react';

interface LiveStatsBulkBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
}

export default function LiveStatsBulkBar({
  selectedCount,
  onClearSelection,
  onDeleteSelected,
}: LiveStatsBulkBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 text-xs font-bold">
        <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black">
          {selectedCount} Selected
        </span>
        <span className="text-slate-300">Visitor / session record(s) selected</span>
      </div>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onClearSelection}
          className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
        >
          Clear Selection
        </button>
        <button
          type="button"
          onClick={onDeleteSelected}
          className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete Selected ({selectedCount})</span>
        </button>
      </div>
    </div>
  );
}
