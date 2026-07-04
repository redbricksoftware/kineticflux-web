import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import i18n from 'i18next';
import { installI18nPreload } from '@/i18n/preload';
import { CANVAS_NAMESPACES, ALL_NAMESPACES, SHELL_NAMESPACES } from '@/i18n/resourceLoader';
import { useAuthStore } from '@/auth/authStore';

// jsdom has no requestIdleCallback, so the setTimeout fallback path runs —
// fake timers make the idle warm-up deterministic.
describe('installI18nPreload', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useAuthStore.setState({ isAuthenticated: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does nothing while unauthenticated', () => {
    const load = vi.spyOn(i18n, 'loadNamespaces').mockResolvedValue();
    installI18nPreload();
    vi.runAllTimers();
    expect(load).not.toHaveBeenCalled();
  });

  it('warms shell + canvas namespaces immediately once authenticated, rest on idle', () => {
    const load = vi.spyOn(i18n, 'loadNamespaces').mockResolvedValue();
    installI18nPreload();

    useAuthStore.setState({ isAuthenticated: true });
    expect(load).toHaveBeenCalledWith([...SHELL_NAMESPACES, ...CANVAS_NAMESPACES]);

    vi.runAllTimers();
    expect(load).toHaveBeenCalledWith([...ALL_NAMESPACES]);
  });

  it('warms immediately when already authenticated at install time', () => {
    const load = vi.spyOn(i18n, 'loadNamespaces').mockResolvedValue();
    useAuthStore.setState({ isAuthenticated: true });
    installI18nPreload();
    expect(load).toHaveBeenCalledWith([...SHELL_NAMESPACES, ...CANVAS_NAMESPACES]);
  });

  it('only warms once across repeated auth flips', () => {
    const load = vi.spyOn(i18n, 'loadNamespaces').mockResolvedValue();
    installI18nPreload();
    useAuthStore.setState({ isAuthenticated: true });
    useAuthStore.setState({ isAuthenticated: false });
    useAuthStore.setState({ isAuthenticated: true });
    vi.runAllTimers();
    // once for canvas + once for the idle sweep
    expect(load).toHaveBeenCalledTimes(2);
  });
});
