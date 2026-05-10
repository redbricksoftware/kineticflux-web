import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Static imports for v1 (all English, one locale = no http-backend overhead yet)
import commonEn from './resources/en/common.json';
import flowsEn from './resources/en/flows.json';
import runsEn from './resources/en/runs.json';
import settingsEn from './resources/en/settings.json';
import adminEn from './resources/en/admin.json';
import assistEn from './resources/en/assist.json';
import errorsEn from './resources/en/errors.json';
import vaultEn from './resources/en/vault.json';

const savedLocale =
  typeof window !== 'undefined' ? localStorage.getItem('kf_locale') : null;

i18n
  .use(initReactI18next)
  .init({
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
      },
    },
    lng: savedLocale ?? 'en',
    fallbackLng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false }, // React already escapes
    debug: import.meta.env.DEV,
  });

export default i18n;
