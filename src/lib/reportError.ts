import i18n from '@/i18n';
import { useAlertStore } from '@/stores/alertStore';
import {
  useErrorConsoleStore,
  type ErrorBoundary,
  type ErrorConsoleEntry,
} from '@/stores/errorConsoleStore';
import { useErrorModalStore } from '@/stores/errorModalStore';

const SUMMARY_MAX = 120;

interface AxiosLikeError {
  response?: {
    status?: number;
    data?: { message?: string; errors?: unknown[] };
  };
  message?: string;
}

function asAxiosLike(err: unknown): AxiosLikeError | null {
  if (err && typeof err === 'object') return err as AxiosLikeError;
  return null;
}

function truncate(message: string): string {
  if (message.length <= SUMMARY_MAX) return message;
  return `${message.slice(0, SUMMARY_MAX)}…`;
}

export function summarizeError(error: unknown, boundary: ErrorBoundary): string {
  const ax = asAxiosLike(error);

  if (boundary === 'save') {
    const errors = ax?.response?.data?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return i18n.t('flowSave.validation', { count: errors.length, ns: 'errors' });
    }
  }

  const status = ax?.response?.status;
  if (typeof status === 'number') {
    return i18n.t('http', { status, ns: 'errors' });
  }

  if (error instanceof Error && error.message) {
    return truncate(error.message);
  }

  if (typeof ax?.message === 'string' && ax.message) {
    return truncate(ax.message);
  }

  return i18n.t('unknown', { ns: 'errors' });
}

export interface ReportErrorInput {
  id: string;
  boundary: ErrorBoundary;
  error: unknown;
  raw?: unknown;
  /** When true (default), fire a toast in addition to console capture. */
  toast?: boolean;
  /** Bypass `summarizeError` and use this string. */
  summaryOverride?: string;
}

export function reportError(input: ReportErrorInput): void {
  const { id, boundary, error, raw, toast = true, summaryOverride } = input;

  if (useErrorConsoleStore.getState().muted.has(id)) {
    return;
  }

  const summary = summaryOverride ?? summarizeError(error, boundary);
  const at = Date.now();

  useErrorConsoleStore.getState().push({ id, boundary, summary, error, raw, at });

  if (!toast) return;

  const entry: ErrorConsoleEntry | undefined = useErrorConsoleStore
    .getState()
    .entries.find((e) => e.id === id);
  if (!entry) return;

  useAlertStore.getState().push({
    variant: 'error',
    title: summary,
    ttl: null,
    action: {
      label: i18n.t('showDetails', { ns: 'errors' }),
      onClick: () => useErrorModalStore.getState().show(entry),
    },
  });
}
