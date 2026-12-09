'use client';

import React from 'react';
import PaginationBar from './PaginationBar';
import { useClientPagination } from '@/hooks/useClientPagination';

export const ROWS_PER_PAGE = 50;
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

interface PagedListProps<T> {
  /** The full filtered list. */
  items: T[];
  getId: (item: T) => string;
  /** Joined filter/search values: a change goes back to page 1. */
  resetKey: string;
  /** localStorage key that remembers this list's page size. */
  storageKey: string;
  itemLabel: string;
  setSelected?: React.Dispatch<React.SetStateAction<Set<string>>>;
  children: (pageItems: T[], toggleSelectPage: () => void) => React.ReactNode;
}

/** All ticked -> untick them, otherwise tick them. Rows on other pages keep their ticks. */
function togglePageSelection(selected: Set<string>, pageIds: string[]): Set<string> {
  const allTicked = pageIds.every((id) => selected.has(id));
  const next = new Set(selected);
  pageIds.forEach((id) => (allTicked ? next.delete(id) : next.add(id)));
  return next;
}

/** Renders one page of a filtered list with the page bar underneath. */
export default function PagedList<T>({ items, getId, resetKey, storageKey, itemLabel, setSelected, children }: PagedListProps<T>) {
  const paging = useClientPagination(items, { defaultPageSize: ROWS_PER_PAGE, resetKey, storageKey });
  const toggleSelectPage = () => setSelected?.((prev) => togglePageSelection(prev, paging.pageItems.map(getId)));

  return (
    <div>
      {children(paging.pageItems, toggleSelectPage)}
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalCount={items.length}
        totalPages={paging.totalPages}
        itemLabel={itemLabel}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageChange={paging.setPage}
        onPageSizeChange={paging.setPageSize}
      />
    </div>
  );
}
