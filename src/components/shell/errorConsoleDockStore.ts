import { create } from 'zustand';

interface ErrorConsoleDockState {
  open: boolean;
  selectedEntryId: string | null;
  openWithEntryId(id: string): void;
  toggle(): void;
  setSelected(id: string | null): void;
}

export const useErrorConsoleDockStore = create<ErrorConsoleDockState>((set) => ({
  open: false,
  selectedEntryId: null,
  openWithEntryId(id) {
    set({ open: true, selectedEntryId: id });
  },
  toggle() {
    set((s) => ({ open: !s.open }));
  },
  setSelected(id) {
    set({ selectedEntryId: id });
  },
}));
