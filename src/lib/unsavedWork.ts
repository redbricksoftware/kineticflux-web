import { useEffect, useSyncExternalStore } from 'react';

/** What a reload was refused for, and stays on the screen because of what a person has typed there. */
export interface KeptAfterRefusal {
  retry: () => Promise<unknown>;
  drop: () => void;
}

const work = new Set<symbol>();
let kept: ReadonlySet<KeptAfterRefusal> = new Set();
const listeners = new Set<() => void>();

function setKept(next: ReadonlySet<KeptAfterRefusal>): void {
  kept = next;
  for (const listener of listeners) listener();
}

export const hasUnsavedWork = (): boolean => work.size > 0;

export function keepAfterRefusal(entry: KeptAfterRefusal): void {
  if (!kept.has(entry)) setKept(new Set([...kept, entry]));
}

export function forgetRefusal(entry: KeptAfterRefusal): void {
  if (kept.has(entry)) setKept(new Set([...kept].filter((other) => other !== entry)));
}

/**
 * While `active`, there is something on the page that a person typed and did not save. A 403 or 404 on
 * a reload then does not take the page away (web-924-05): `newQueryCache` keeps the data until all such
 * work is saved, given up or gone from the page.
 */
export function useUnsavedWork(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const id = Symbol();
    work.add(id);
    return () => {
      work.delete(id);
      // Not at once: an effect that runs again adds its work back.
      queueMicrotask(() => {
        if (work.size > 0 || kept.size === 0) return;
        const dropped = kept;
        setKept(new Set());
        for (const entry of dropped) entry.drop();
      });
    };
  }, [active]);
}

export function useKeptAfterRefusal(): ReadonlySet<KeptAfterRefusal> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => kept,
  );
}
