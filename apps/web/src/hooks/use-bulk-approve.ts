import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ValueView } from '@lomi/core';
import { ApiError } from '@/lib/api';
import { serverMessage } from '@/lib/errors';
import { documentsKey, requestReview } from '@/lib/queries';

export interface BulkFailure {
  value: ValueView;
  message: string;
}

export interface BulkResult {
  total: number;
  approved: ValueView[];
  failures: BulkFailure[];
  /** True when the run stopped early (rate limit or network error), leaving later values untouched. */
  stoppedEarly: boolean;
}

export interface BulkProgress {
  /** 1-based position of the request in flight. */
  current: number;
  total: number;
}

const MAX_LISTED_FAILURES = 2;

function stopsTheRun(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.code === 'rate_limited' || error.code === 'NETWORK_ERROR';
}

function endWithPeriod(text: string): string {
  const trimmed = text.trim();
  return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
}

function pluralValues(count: number): string {
  return count === 1 ? '1 value' : `${count} values`;
}

export function bulkToastMessage(result: BulkResult): string {
  const { total, approved, failures, stoppedEarly } = result;
  if (failures.length === 0) return `Approved ${pluralValues(approved.length)}.`;

  const prefix = `Approved ${approved.length} of ${total}.`;
  const lastFailure = failures[failures.length - 1];
  if (stoppedEarly && lastFailure) return `${prefix} ${endWithPeriod(lastFailure.message)}`;

  const listed = failures
    .slice(0, MAX_LISTED_FAILURES)
    .map((failure) => `${failure.value.label}: ${failure.message.trim().replace(/\.$/, '')}`)
    .join('; ');
  const hidden = failures.length - MAX_LISTED_FAILURES;
  const more = hidden > 0 ? ` and ${hidden} more` : '';
  return `${prefix} ${listed}${more}.`;
}

/** Approves the given values one request at a time and refreshes the document once at the end. */
export function useBulkApprove(documentId: string) {
  const client = useQueryClient();
  const [progress, setProgress] = useState<BulkProgress | null>(null);

  async function approveAll(values: readonly ValueView[]): Promise<BulkResult> {
    const result: BulkResult = { total: values.length, approved: [], failures: [], stoppedEarly: false };
    for (const [index, value] of values.entries()) {
      setProgress({ current: index + 1, total: values.length });
      try {
        await requestReview(value.id, { decision: 'approved' });
        result.approved.push(value);
      } catch (error) {
        result.failures.push({ value, message: serverMessage(error) });
        if (stopsTheRun(error)) {
          result.stoppedEarly = true;
          break;
        }
      }
    }
    if (result.approved.length > 0) {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['document', documentId] }),
        client.invalidateQueries({ queryKey: documentsKey }),
      ]);
    }
    setProgress(null);
    return result;
  }

  return { approveAll, progress, isRunning: progress !== null };
}
