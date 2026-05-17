import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import commonEn from './resources/en/common.json';
import flowsEn from './resources/en/flows.json';
import runsEn from './resources/en/runs.json';
import settingsEn from './resources/en/settings.json';
import adminEn from './resources/en/admin.json';
import assistEn from './resources/en/assist.json';
import errorsEn from './resources/en/errors.json';
import vaultEn from './resources/en/vault.json';
import authEn from './resources/en/auth.json';
import canvasEn from './resources/en/canvas.json';
import platformEn from './resources/en/platform.json';

/**
 * Initialize the test i18n instance with real English resources.
 *
 * Tests that assert on rendered text need the actual English copy; tests that
 * intentionally want the key (for stability against copy changes) can still
 * assert on a key path — i18next falls back to the key when the resource is
 * missing.
 *
 * Safe to call multiple times.
 */
export function setupI18nForTests(): void {
  if (i18n.isInitialized) return;
  i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    defaultNS: 'common',
    resources: {
      en: {
        common: commonEn,
        flows: flowsEn,
        runs: runsEn,
        settings: settingsEn,
        admin: adminEn,
        assist: assistEn,
        errors: errorsEn,
        vault: vaultEn,
        auth: authEn,
        canvas: canvasEn,
        platform: platformEn,
      },
    },
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}
