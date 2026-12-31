import { useLayoutEffect, useSyncExternalStore } from 'react';

const openDialogs = new Set<symbol>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Registers an open modal/dialog so global canvas keyboard shortcuts (such as
 * Backspace/Delete node deletion or canvas undo/redo) stay disabled while any
 * dialog is visible.
 */
export function useRegisterOpenDialog(open: boolean): void {
  useLayoutEffect(() => {
    if (!open) return;
    const id = Symbol();
    openDialogs.add(id);
    notify();
    return () => {
      openDialogs.delete(id);
      notify();
    };
  }, [open]);
}

export function hasOpenDialog(): boolean {
  return openDialogs.size > 0;
}

export function useHasOpenDialog(): boolean {
  return useSyncExternalStore(subscribe, hasOpenDialog, () => false);
}
