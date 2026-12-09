'use client';

import React from 'react';
import { AlertCircle, Loader2, Trash2 } from 'lucide-react';
import { DeleteModalState } from './types';

interface DeleteConfirmationModalProps {
  deleteModal: DeleteModalState;
  setDeleteModal: React.Dispatch<React.SetStateAction<DeleteModalState>>;
  isDeleting: boolean;
  onConfirmDelete: () => void;
}

export default function DeleteConfirmationModal({
  deleteModal,
  setDeleteModal,
  isDeleting,
  onConfirmDelete,
}: DeleteConfirmationModalProps) {
  if (!deleteModal.open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
      onClick={() => !isDeleting && setDeleteModal((p) => ({ ...p, open: false }))}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Delete {deleteModal.ids.length}{' '}
              {deleteModal.mode === 'chats'
                ? 'Visitor / Chat Session(s)'
                : deleteModal.mode === 'calls'
                  ? 'Call Item(s)'
                  : deleteModal.mode === 'scheduled'
                    ? 'Scheduled Callback(s)'
                    : 'Live Chat Lead(s)'}
              ?
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              This action permanently removes the selected records from MongoDB.
            </p>
          </div>
        </div>

        {(deleteModal.mode === 'chats' || deleteModal.mode === 'leads') && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={deleteModal.cascade}
              onChange={(e) =>
                setDeleteModal((prev) => ({ ...prev, cascade: e.target.checked }))
              }
              className="w-4 h-4 mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span className="text-slate-700 font-medium leading-relaxed">
              {deleteModal.mode === 'chats'
                ? 'Also delete linked Leads & Call Logs created by these chats (recommended when cleaning up test chats)'
                : 'Also delete linked Live Chat sessions & Call Logs for these leads'}
            </span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={isDeleting}
            onClick={() => setDeleteModal((p) => ({ ...p, open: false }))}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirmDelete}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {isDeleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

