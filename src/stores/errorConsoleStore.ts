import { create } from 'zustand';
import { redactCredentials } from '@/lib/redactCredentials';

export type ErrorBoundary = 'save' | 'load' | 'run' | 'http' | 'storage' | 'stream' | 'render';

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
    // XC-secrets-F3: redact credential-shaped keys from the raw payload and
    // error object before storing, so the console never holds a raw secret.
    // Mirrors the @kineticflux/logger key-based redaction contract:
    //   - plain objects and arrays are traversed recursively.
    //   - class instances (Error, AxiosError, etc.) pass through untouched.
    const safeError = redactCredentials(entry.error);
    const safeRaw = entry.raw !== undefined ? redactCredentials(entry.raw) : undefined;
    const existing = entries.find(
      (e) => e.id === entry.id && entry.at - e.at <= DEDUP_WINDOW_MS,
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
