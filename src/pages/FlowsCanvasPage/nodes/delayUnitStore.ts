import { useCallback, useState, useSyncExternalStore } from 'react';

export type DelayUnit = 'seconds' | 'minutes';

const unitByNode = new Map<string, DelayUnit>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}

export function initialDelayUnitFor(durationMs: unknown): DelayUnit {
  if (
    typeof durationMs === 'number' &&
    Number.isFinite(durationMs) &&
    durationMs >= 60_000 &&
    durationMs % 60_000 === 0
  ) {
    return 'minutes';
  }
  return 'seconds';
}

export function setDelayUnit(nodeId: string, unit: DelayUnit): void {
  if (unitByNode.get(nodeId) === unit) return;
  unitByNode.set(nodeId, unit);
  notify();
}

export function resetDelayUnitsForTests(): void {
  unitByNode.clear();
  notify();
}

/**
 * Shares the chosen display unit (`seconds` / `minutes`) between a Delay step's
 * canvas card and its right-hand settings panel. Falls back to local state when
 * no `nodeId` is supplied (for example, isolated component tests).
 */
export function useDelayUnit(
  nodeId: string | undefined,
  durationMs: unknown,
): [DelayUnit, (next: DelayUnit) => void] {
  const [localUnit, setLocalUnit] = useState<DelayUnit>(() => initialDelayUnitFor(durationMs));

  const sharedUnit = useSyncExternalStore(
    subscribe,
    () => (nodeId ? (unitByNode.get(nodeId) ?? initialDelayUnitFor(durationMs)) : localUnit),
    () => initialDelayUnitFor(durationMs),
  );

  const update = useCallback(
    (next: DelayUnit) => {
      if (nodeId) {
        setDelayUnit(nodeId, next);
      } else {
        setLocalUnit(next);
      }
    },
    [nodeId],
  );

  return [nodeId ? sharedUnit : localUnit, update];
}
