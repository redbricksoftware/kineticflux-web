import { create } from 'zustand';
import { isAxiosError } from 'axios';
import { redactCredentials } from '@/lib/redactCredentials';

/**
 * SEV-H fix: project an AxiosError to a safe plain-object shape BEFORE
 * redactCredentials runs.  AxiosError is a class instance so redactCredentials
 * (plain-object-only contract) would pass it through untouched, leaving
 * `.config.headers.Authorization = 'Bearer <live-token>'` intact.
 * JSON.stringify(entry) in the clipboard copy path would then emit the token.
 *
 * The projection keeps the fields needed by the UI:
 *   - message / code — shown in ErrorConsoleDock pre-block
 *   - status         — shown in the dock boundary label
 *   - data           — passed through redactCredentials (holds response body;
 *                      validation errors live at data.errors after projection)
 *
 * Everything else (.config, .request, .stack, prototype chain) is dropped.
 * After projection redactCredentials scrubs any residual credential keys in data.
 */
function projectError(err: unknown): unknown {
  if (isAxiosError(err)) {
    return {
      message: err.message,
      code: err.code,
      status: err.response?.status,
      data: redactCredentials(err.response?.data),
    };
  }
  return err;
}

// 'publish' is deliberately distinct from 'save': both can carry a
// ValidationError[] body, but they are different user actions with different
// recovery paths, and the console's boundary label is how a user tells the two
// apart when triaging. Do not fold publish into save (BUG-QA-3).
export type ErrorBoundary =
  | 'save'
  | 'publish'
  | 'load'
  | 'run'
  | 'http'
  | 'storage'
  | 'stream'
  | 'render';

export interface ErrorConsoleEntry {
  /** Stable id used for dedup and mute. Examples: 'canvas.save', 'canvas.load', 'runs.start'. */
  id: string;
  boundary: ErrorBoundary;
  /** One-line, already-i18n'd. */
  summary: string;
  /** Original Error / unknown. */
  error: unknown;
  /** Optional raw payload (axios response body, malformed event, etc). */
  raw?: unknown;
  /** Wall-clock ms when reported (most recent occurrence). */
  at: number;
  /** Number of times this entry has been pushed within a single dedup window. Always >=1. */
  count: number;
}

export const RING_CAP = 50;
export const DEDUP_WINDOW_MS = 60_000;
export const MUTE_KEY = 'kf_error_console_muted';

interface ErrorConsoleState {
  entries: ErrorConsoleEntry[];
  muted: Set<string>;
  push(entry: Omit<ErrorConsoleEntry, 'count'>): void;
  clear(): void;
  mute(id: string): void;
  unmute(id: string): void;
}

function persistMuted(muted: Set<string>): void {
  try {
    sessionStorage.setItem(MUTE_KEY, JSON.stringify([...muted]));
  } catch {
    // sessionStorage unavailable (private mode, SSR, etc) — silent fallback.
  }
}

export const useErrorConsoleStore = create<ErrorConsoleState>((set, get) => ({
  entries: [],
  muted: new Set<string>(),
  push(entry) {
    const { muted, entries } = get();
    if (muted.has(entry.id)) return;
    // XC-secrets-F3 / SEV-H: project AxiosErrors to a safe plain shape first
    // (drops .config/.request that carry Authorization headers), THEN run
    // redactCredentials to scrub any residual credential keys in the response
    // body.  Plain objects and Error instances go straight to redactCredentials.
    const safeError = redactCredentials(projectError(entry.error));
    const safeRaw = entry.raw !== undefined
      ? redactCredentials(projectError(entry.raw))
      : undefined;
    // web-36-F4: use Math.abs so an out-of-order or clock-adjusted 'at' value
    // (where entry.at < e.at) is not incorrectly treated as within the window.
    const existing = entries.find(
      (e) => e.id === entry.id && Math.abs(entry.at - e.at) <= DEDUP_WINDOW_MS,
    );
    if (existing) {
      const updated: ErrorConsoleEntry = {
        ...existing,
        at: entry.at,
        error: safeError,
        raw: safeRaw,
        summary: entry.summary,
        count: existing.count + 1,
      };
      set({
        entries: [updated, ...entries.filter((e) => e !== existing)],
      });
      return;
    }
    const inserted: ErrorConsoleEntry = { ...entry, error: safeError, raw: safeRaw, count: 1 };
    set({ entries: [inserted, ...entries].slice(0, RING_CAP) });
  },
  clear() {
    set({ entries: [] });
  },
  mute(id) {
    const muted = new Set(get().muted);
    muted.add(id);
    persistMuted(muted);
    set({ muted });
  },
  unmute(id) {
    const muted = new Set(get().muted);
    muted.delete(id);
    persistMuted(muted);
    set({ muted });
  },
}));

export function hydrateMutedFromSession(): void {
  try {
    const raw = sessionStorage.getItem(MUTE_KEY);
    if (!raw) return;
    const ids = JSON.parse(raw) as unknown;
    if (!Array.isArray(ids)) return;
    useErrorConsoleStore.setState({
      muted: new Set(ids.filter((x): x is string => typeof x === 'string')),
    });
  } catch {
    // sessionStorage unavailable or corrupt JSON — leave muted as empty set.
  }
}
