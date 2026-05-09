import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

/**
 * Initialize a minimal i18n instance for Vitest.
 * - Returns the key itself when no resource is present (t('foo.bar') → 'foo.bar').
 * - Tests assert on keys, not copy — translation copy changes don't break tests.
 * - Safe to call multiple times; skips re-init if already initialized.
 */
export function setupI18nForTests(): void {
  if (i18n.isInitialized) return;
  i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: {} },
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}
