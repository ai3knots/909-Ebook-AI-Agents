'use client';

import { useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { getErrorMessage } from '@/lib/shared/actionResult';

export interface AsyncActionToastOptions<TResult> {
  loadingMessage?: string;
  successMessage?: string | ((result: TResult) => string);
  errorMessage?: string;
  toastId?: string;
}

/**
 * Reusable hook that wraps async Server Action / API calls with automatic
 * `isLoading` state and standardized `react-hot-toast` feedback.
 */
export function useAsyncAction<TArgs extends any[], TResult extends { success?: boolean; error?: string } | any>(
  fn: (...args: TArgs) => Promise<TResult>,
  defaultOptions?: AsyncActionToastOptions<TResult>
) {
  const [isLoading, setIsLoading] = useState(false);

  const execute = useCallback(
    async (
      args: TArgs,
      overrideOptions?: AsyncActionToastOptions<TResult>
    ): Promise<TResult | null> => {
      const opts = { ...defaultOptions, ...overrideOptions };
      const toastId = opts.toastId;

      setIsLoading(true);
      if (opts.loadingMessage) {
        toast.loading(opts.loadingMessage, toastId ? { id: toastId } : undefined);
      }

      try {
        const result = await fn(...args);

        if (
          result &&
          typeof result === 'object' &&
          'success' in result &&
          result.success === false
        ) {
          const resultError =
            'error' in result && typeof (result as { error?: unknown }).error === 'string'
              ? (result as { error: string }).error
              : undefined;
          const msg = resultError || opts.errorMessage || 'Operation failed.';
          toast.error(msg, toastId ? { id: toastId } : undefined);
          return result;
        }

        if (opts.successMessage) {
          const msg =
            typeof opts.successMessage === 'function'
              ? opts.successMessage(result)
              : opts.successMessage;
          toast.success(msg, toastId ? { id: toastId } : undefined);
        } else if (opts.loadingMessage && toastId) {
          toast.dismiss(toastId);
        }

        return result;
      } catch (err) {
        const msg = getErrorMessage(err, opts.errorMessage || 'Operation failed.');
        toast.error(msg, toastId ? { id: toastId } : undefined);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [fn, defaultOptions]
  );

  return { execute, isLoading };
}
