import { create } from 'zustand';

// 'warning' exists for outcomes that partly succeeded — a bulk action that
// enqueued some items and rejected others is neither a success nor an error,
// and reporting it as either lies about what happened.
export type AlertVariant = 'success' | 'error' | 'warning' | 'info';

export interface AlertAction {
  label: string;
  onClick: () => void;
}

export interface Alert {
  id: string;
  variant: AlertVariant;
  title: string;
  description?: string;
  /** ms before auto-dismiss. Pass `null` to keep the alert sticky until manually dismissed. Default 4000. */
  ttl?: number | null;
  action?: AlertAction;
  /** An alert with the key of one that still shows takes its place. */
  dedupeKey?: string;
}

interface AlertStore {
  alerts: Alert[];
  push(alert: Omit<Alert, 'id'>): void;
  dismiss(id: string): void;
}

const DEFAULT_TTL = 4000;

// Monotonic counter for ids. Two pushes in the same tick previously collided on
// `${Date.now()}-${Math.random()...}` (same ms + a rare random-suffix clash),
// which let one alert's dismiss/timer act on the other. A simple incrementing
// counter is collision-free and deterministic for tests.
let nextId = 0;

// Track each alert's pending auto-dismiss timer so a manual dismiss (or a
// replace) can clear it. Without this, a manually-dismissed alert still fired
// its timer later → a redundant `dismiss` (set-state after the row was already
// removed) and a leaked timer handle.
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(id: string): void {
  const handle = timers.get(id);
  if (handle !== undefined) {
    clearTimeout(handle);
    timers.delete(id);
  }
}

export const useAlertStore = create<AlertStore>((set, get) => ({
  alerts: [],
  push(alert) {
    const shown = alert.dedupeKey === undefined ? undefined : get().alerts.find((a) => a.dedupeKey === alert.dedupeKey);
    const id = shown?.id ?? `alert-${nextId++}`;
    clearTimer(id);
    const ttl = alert.ttl === undefined ? DEFAULT_TTL : alert.ttl;
    const next: Alert = { ...alert, id };
    set({ alerts: shown ? get().alerts.map((a) => (a.id === id ? next : a)) : [...get().alerts, next] });
    if (ttl !== null) {
      const handle = setTimeout(() => {
        timers.delete(id);
        get().dismiss(id);
      }, ttl);
      timers.set(id, handle);
    }
  },
  dismiss(id) {
    clearTimer(id);
    set({ alerts: get().alerts.filter((a) => a.id !== id) });
  },
}));
