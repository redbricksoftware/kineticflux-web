import i18n from '@/i18n';
import { redactRunText } from '@/lib/redactRunOutput';
import { useAlertStore } from '@/stores/alertStore';
import {
  useErrorConsoleStore,
  type ErrorBoundary,
  type ErrorConsoleEntry,
} from '@/stores/errorConsoleStore';
import { useErrorModalStore } from '@/stores/errorModalStore';

const SUMMARY_MAX = 120;

// web-14-F6: the message-fallback branch of summarizeError must not echo a
// raw message that may contain a credential (e.g. a failed-fetch URL with a
// signed query param, or a network error whose message includes an auth header).
// Pattern mirrors the logger SENSITIVE_KEYS list (key-based heuristic applied to
// the message string as a last-resort guard).
const SENSITIVE_MESSAGE_PATTERN =
  /token|secret|password|apikey|api_key|authorization|bearer|credential/i;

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

/** What is left of a word at the end, by the rule of `cleanAndCut` in svc: only scripts without spaces can be cut anywhere, and signs that a password can have, such as "§", end no word. */
const SPLIT_WORD = /(?:(?!(?![!-\u0dff\u2000-\u2e7f])[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}])\S)+$/u;

/**
 * Without credentials, and then cut: a part of a credential has no longer the form of one. The word that
 * the cut splits is left out, since not every form is known.
 */
function shorten(message: string): string {
  const clean = redactRunText(message);
  if (clean.length <= SUMMARY_MAX) return clean;
  return `${clean.slice(0, SUMMARY_MAX).replace(SPLIT_WORD, '')}…`;
}

export function summarizeError(error: unknown, boundary: ErrorBoundary): string {
  const ax = asAxiosLike(error);

  if (boundary === 'save') {
    const errors = ax?.response?.data?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return i18n.t('flowSave.validation', { count: errors.length, ns: 'errors' });
    }
  }

  // BUG-QA-3: publish gets its own summary, not save's. The two 422s look
  // alike on the wire but are different actions — "Publish failed" is what the
  // user needs to read in the console, and a save-worded summary on a publish
  // entry sends them looking at the wrong thing.
  if (boundary === 'publish') {
    const errors = ax?.response?.data?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      return i18n.t('flowPublish.validation', { count: errors.length, ns: 'errors' });
    }
  }

  const status = ax?.response?.status;
  if (typeof status === 'number') {
    return i18n.t('http', { status, ns: 'errors' });
  }

  if (error instanceof Error && error.message) {
    // web-14-F6: if the message looks like it could carry a credential/PII,
    // fall through to the generic unknown string rather than leaking it into
    // the visible toast. This is defense-in-depth — svc should never embed
    // secrets in error messages, but we guard the client-side path too.
    if (SENSITIVE_MESSAGE_PATTERN.test(error.message)) {
      return i18n.t('unknown', { ns: 'errors' });
    }
    return shorten(error.message);
  }

  if (typeof ax?.message === 'string' && ax.message) {
    if (SENSITIVE_MESSAGE_PATTERN.test(ax.message)) {
      return i18n.t('unknown', { ns: 'errors' });
    }
    return shorten(ax.message);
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
    dedupeKey: `error:${id}`,
    title: summary,
    ttl: null,
    action: {
      label: i18n.t('showDetails', { ns: 'errors' }),
      onClick: () => useErrorModalStore.getState().show(entry),
    },
  });
}
