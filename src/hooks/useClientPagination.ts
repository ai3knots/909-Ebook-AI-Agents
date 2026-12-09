'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';

interface ClientPaginationOptions {
  defaultPageSize: number;
  /** When this value changes (filters, search), the list goes back to page 1. */
  resetKey: string;
  /** localStorage key that remembers the chosen page size. */
  storageKey: string;
}

const SIZE_EVENT = 'client-pagination-size';

function subscribe(onChange: () => void) {
  window.addEventListener(SIZE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SIZE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readStoredSize(storageKey: string, fallback: number): number {
  try {
    const stored = Number(window.localStorage.getItem(storageKey));
    return stored > 0 ? stored : fallback;
  } catch {
    return fallback;
  }
}

/** Pages an already-filtered list in the browser, so totals and filters keep using the full list. */
export function useClientPagination<T>(items: T[], { defaultPageSize, resetKey, storageKey }: ClientPaginationOptions) {
  const pageSize = useSyncExternalStore(
    subscribe,
    () => readStoredSize(storageKey, defaultPageSize),
    () => defaultPageSize
  );
  const [position, setPosition] = useState({ page: 1, key: resetKey });

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const requested = position.key === resetKey ? position.page : 1;
  // Clamp so deleting the last rows of a page lands on the new last page.
  const page = Math.min(requested, totalPages);
  if (position.key !== resetKey || position.page !== page) {
    setPosition({ page, key: resetKey });
  }

  const setPage = useCallback((next: number) => setPosition({ page: next, key: resetKey }), [resetKey]);

  const setPageSize = useCallback(
    (next: number) => {
      try {
        window.localStorage.setItem(storageKey, String(next));
      } catch {
        // Storage blocked: the default size stays.
      }
      window.dispatchEvent(new Event(SIZE_EVENT));
      setPosition({ page: 1, key: resetKey });
    },
    [resetKey, storageKey]
  );

  const pageItems = items.slice((page - 1) * pageSize, page * pageSize);

  return { page, pageSize, totalPages, pageItems, setPage, setPageSize };
}
