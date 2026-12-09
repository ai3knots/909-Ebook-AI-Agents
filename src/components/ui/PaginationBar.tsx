'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  itemLabel?: string;
  pageSizeOptions?: number[];
  isLoading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}

function getPageNumbers(current: number, total: number): Array<number | '...'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | '...'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('...');
  pages.push(total);
  return pages;
}

/** Standardized CRM table pagination bar with range counter, per-page picker, and ellipsis pages. */
export default function PaginationBar({
  page,
  pageSize,
  totalCount,
  totalPages,
  itemLabel = 'items',
  pageSizeOptions = [10, 20, 50, 100],
  isLoading = false,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const startIdx = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(page * pageSize, totalCount);

  return (
    <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 text-xs font-semibold text-slate-500">
        <span>
          Showing <strong className="text-slate-800">{startIdx}</strong>–
          <strong className="text-slate-800">{endIdx}</strong> of{' '}
          <strong className="text-slate-800">{totalCount.toLocaleString()}</strong> {itemLabel}
        </span>
        {onPageSizeChange && (
          <>
            <span className="text-slate-300">|</span>
            <label className="inline-flex items-center gap-1.5">
              <span>Per page:</span>
              <select
                value={pageSize}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 cursor-pointer"
              >
                {pageSizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1 || isLoading}
          className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft size={14} />
          Prev
        </button>

        {getPageNumbers(page, Math.max(1, totalPages)).map((item, idx) =>
          item === '...' ? (
            <span key={`ellipsis-${idx}`} className="px-2 text-xs font-bold text-slate-400">
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              disabled={isLoading}
              className={`min-w-[32px] h-8 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                page === item
                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(Math.max(1, totalPages), page + 1))}
          disabled={page >= totalPages || isLoading}
          className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          Next
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
