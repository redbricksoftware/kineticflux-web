import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import resourcesToBackend from 'i18next-resources-to-backend';
import { loadResource, CORE_NAMESPACES } from './resourceLoader';

export const SUPPORTED_LOCALES = ['en', 'fr', 'es'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];

export function normalizeLocale(raw: string | null | undefined): LocaleCode {
  if (!raw) return 'en';
  const lower = raw.toLowerCase();
  const base = lower.split(/[-_]/)[0] ?? lower;
  if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) {
    return base as LocaleCode;
  }
  return 'en';
}

/**
 * Initialize i18next with lazy per-(locale, namespace) loading (WEB-PERF-002).
 *
 * Importing this module has NO side effects — main.tsx awaits initI18n()
 * inside bootstrap(), in parallel with the auth rehydrate that already blocks
 * first paint. Only the core namespaces (common/errors/auth — the set every
 * imperative consumer and the public auth pages need) are loaded up front;
 * everything else arrives on demand via react-i18next Suspense, the post-auth
 * canvas preload, or the idle warm-up (see i18n/preload.ts).
 *
 * If a bundle fetch fails, i18next still initializes (it logs `failedLoading`
 * and `t` falls back to en, then to the key) — degraded copy, never a blank
 * screen.
 */
export async function initI18n(): Promise<void> {
  if (i18n.isInitialized) return;

  const savedLocale =
    typeof window !== 'undefined' ? localStorage.getItem('kf_locale') : null;

  await i18n
    .use(resourcesToBackend((lng: string, ns: string) => loadResource(lng, ns)))
    .use(initReactI18next)
    .init({
      lng: normalizeLocale(savedLocale),
      fallbackLng: 'en',
      ns: [...CORE_NAMESPACES],
      defaultNS: 'common',
      interpolation: { escapeValue: false },
      debug: import.meta.env.DEV,
    });

  // WCAG 3.1.1 (Language of Page): react-i18next does not sync the DOM `lang`
  // attribute on its own — set it from the resolved initial locale and keep it
  // in sync on every switch (LanguageSwitcher only calls i18n.changeLanguage(),
  // it doesn't touch the DOM).
  if (typeof document !== 'undefined') {
    document.documentElement.lang = i18n.resolvedLanguage ?? i18n.language;
    i18n.on('languageChanged', (lng) => {
      document.documentElement.lang = lng;
    });
  }
}

export default i18n;
