import { create } from 'zustand';
import type { ErrorConsoleEntry } from './errorConsoleStore';

interface ErrorModalState {
  entry: ErrorConsoleEntry | null;
  show(entry: ErrorConsoleEntry): void;
  close(): void;
}

export const useErrorModalStore = create<ErrorModalState>((set) => ({
  entry: null,
  show(entry) {
    set({ entry });
  },
  close() {
    set({ entry: null });
  },
}));
