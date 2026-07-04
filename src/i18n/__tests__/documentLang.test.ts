import { describe, it, expect, beforeEach, vi } from 'vitest';

// WEB-XUX-002: <html lang> must track the active locale (WCAG 3.1.1). These
// tests exercise the REAL production i18n module's initI18n() (not testUtils'
// English-only sync init). src/test/setup.ts already initialized the shared
// i18next singleton in this file's module registry, so we vi.resetModules()
// to get a fresh, uninitialized singleton before importing '@/i18n'.
describe('document.documentElement.lang sync', () => {
  beforeEach(() => {
    vi.resetModules();
    document.documentElement.lang = '';
    localStorage.removeItem('kf_locale');
  });

  it('does NOT touch the lang attribute on bare import (no init side effect)', async () => {
    await import('@/i18n');
    expect(document.documentElement.lang).toBe('');
  });

  it('sets the initial lang attribute from the resolved locale after initI18n', async () => {
    const { default: i18n, initI18n } = await import('@/i18n');
    await initI18n();
    expect(document.documentElement.lang).toBe(i18n.resolvedLanguage ?? i18n.language);
  });

  it('updates the lang attribute when the locale changes', async () => {
    const { default: i18n, initI18n } = await import('@/i18n');
    await initI18n();
    await i18n.changeLanguage('fr');
    expect(document.documentElement.lang).toBe('fr');

    await i18n.changeLanguage('es');
    expect(document.documentElement.lang).toBe('es');
  });

  it('initI18n is idempotent', async () => {
    const { initI18n } = await import('@/i18n');
    await initI18n();
    await expect(initI18n()).resolves.toBeUndefined();
  });

  it('honors a saved kf_locale', async () => {
    localStorage.setItem('kf_locale', 'fr');
    const { default: i18n, initI18n } = await import('@/i18n');
    await initI18n();
    expect(i18n.language).toBe('fr');
    expect(document.documentElement.lang).toBe('fr');
  });
});
