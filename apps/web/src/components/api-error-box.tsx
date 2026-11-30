'use client';

import { ApiError } from '@/lib/api/core';

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

interface Props {
  error: unknown;
  onRetry?: () => void;
  /** For errors about a past action: Next keeps visited pages alive, so they would linger. */
  onDismiss?: () => void;
}

export function ApiErrorBox({ error, onRetry, onDismiss }: Props) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
    >
      <span>{errorMessage(error)}</span>
      <span className="flex gap-3">
        {onRetry && (
          <button type="button" onClick={onRetry} className="font-medium underline">
            Retry
          </button>
        )}
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="font-medium underline">
            Dismiss
          </button>
        )}
      </span>
    </div>
  );
}
