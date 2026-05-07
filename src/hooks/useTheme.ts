import { useEffect } from 'react';
import { useThemeStore } from '@/stores/themeStore';

/**
 * Reads the persisted theme preference and applies/removes the `.dark`
 * class on `<html>`. Also listens to the OS `prefers-color-scheme` media
 * query when pref is "system".
 *
 * Call this once at the top of AppShell.
 */
export function useTheme() {
  const pref = useThemeStore((s) => s.pref);

  useEffect(() => {
    const root = document.documentElement;

    function apply(isDark: boolean) {
      root.classList.toggle('dark', isDark);
    }

    if (pref === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      apply(mq.matches);
      const handler = (e: MediaQueryListEvent) => apply(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }

    apply(pref === 'dark');
  }, [pref]);
}
