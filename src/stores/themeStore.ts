import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ThemePref = 'light' | 'dark' | 'system';

interface ThemeStore {
  pref: ThemePref;
  setPref(pref: ThemePref): void;
}

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set) => ({
      pref: 'system',
      setPref(pref) {
        set({ pref });
      },
    }),
    { name: 'kf-theme' },
  ),
);
