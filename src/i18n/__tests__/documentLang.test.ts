import { describe, it, expect } from 'vitest';
import i18n from 'i18next';

// WEB-XUX-002: <html lang> must track the active locale (WCAG 3.1.1). This
// imports the REAL production i18n module (not testUtils' English-only test
// init) specifically to exercise its document.documentElement.lang side
// effect. Safe in isolation — vitest gives each test file its own module
// registry, so re-initializing the i18next singleton here doesn't leak into
// other test files.
describe('document.documentElement.lang sync', () => {
  it('sets the initial lang attribute from the resolved locale on import', async () => {
    await import('@/i18n');
    expect(document.documentElement.lang).toBe(i18n.resolvedLanguage ?? i18n.language);
  });

  it('updates the lang attribute when the locale changes', async () => {
    await import('@/i18n');
    await i18n.changeLanguage('fr');
    expect(document.documentElement.lang).toBe('fr');

    await i18n.changeLanguage('es');
    expect(document.documentElement.lang).toBe('es');
  });
});
