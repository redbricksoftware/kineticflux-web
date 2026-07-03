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
import flowIoEn from './resources/en/flow-io.json';
import platformEn from './resources/en/platform.json';
import platformConnectorVendorHealthEn from './resources/en/platform-connector-vendor-health.json';
import platformCostUsageEn from './resources/en/platform-cost-usage.json';
import platformQueueHealthEn from './resources/en/platform-queue-health.json';
import platformWebhookDeliverabilityEn from './resources/en/platform-webhook-deliverability.json';
import templatePickerEn from './resources/en/template-picker.json';
import componentsEn from './resources/en/components.json';
import assistSettingsEn from './resources/en/assist-settings.json';
import orgAssistEn from './resources/en/org-assist.json';

import commonFr from './resources/fr/common.json';
import flowsFr from './resources/fr/flows.json';
import runsFr from './resources/fr/runs.json';
import settingsFr from './resources/fr/settings.json';
import adminFr from './resources/fr/admin.json';
import assistFr from './resources/fr/assist.json';
import errorsFr from './resources/fr/errors.json';
import vaultFr from './resources/fr/vault.json';
import authFr from './resources/fr/auth.json';
import canvasFr from './resources/fr/canvas.json';
import flowIoFr from './resources/fr/flow-io.json';
import platformFr from './resources/fr/platform.json';
import platformConnectorVendorHealthFr from './resources/fr/platform-connector-vendor-health.json';
import platformCostUsageFr from './resources/fr/platform-cost-usage.json';
import platformQueueHealthFr from './resources/fr/platform-queue-health.json';
import platformWebhookDeliverabilityFr from './resources/fr/platform-webhook-deliverability.json';
import templatePickerFr from './resources/fr/template-picker.json';
import componentsFr from './resources/fr/components.json';
import assistSettingsFr from './resources/fr/assist-settings.json';
import orgAssistFr from './resources/fr/org-assist.json';

import commonEs from './resources/es/common.json';
import flowsEs from './resources/es/flows.json';
import runsEs from './resources/es/runs.json';
import settingsEs from './resources/es/settings.json';
import adminEs from './resources/es/admin.json';
import assistEs from './resources/es/assist.json';
import errorsEs from './resources/es/errors.json';
import vaultEs from './resources/es/vault.json';
import authEs from './resources/es/auth.json';
import canvasEs from './resources/es/canvas.json';
import flowIoEs from './resources/es/flow-io.json';
import platformEs from './resources/es/platform.json';
import platformConnectorVendorHealthEs from './resources/es/platform-connector-vendor-health.json';
import platformCostUsageEs from './resources/es/platform-cost-usage.json';
import platformQueueHealthEs from './resources/es/platform-queue-health.json';
import platformWebhookDeliverabilityEs from './resources/es/platform-webhook-deliverability.json';
import templatePickerEs from './resources/es/template-picker.json';
import componentsEs from './resources/es/components.json';
import assistSettingsEs from './resources/es/assist-settings.json';
import orgAssistEs from './resources/es/org-assist.json';

export const SUPPORTED_LOCALES = ['en', 'fr', 'es'] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];

function normalizeLocale(raw: string | null | undefined): LocaleCode {
  if (!raw) return 'en';
  const lower = raw.toLowerCase();
  const base = lower.split(/[-_]/)[0] ?? lower;
  if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) {
    return base as LocaleCode;
  }
  return 'en';
}

const savedLocale =
  typeof window !== 'undefined' ? localStorage.getItem('kf_locale') : null;

i18n.use(initReactI18next).init({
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
      'flow-io': flowIoEn,
      platform: platformEn,
      'platform-connector-vendor-health': platformConnectorVendorHealthEn,
      'platform-cost-usage': platformCostUsageEn,
      'platform-queue-health': platformQueueHealthEn,
      'platform-webhook-deliverability': platformWebhookDeliverabilityEn,
      'template-picker': templatePickerEn,
      components: componentsEn,
      'assist-settings': assistSettingsEn,
      'org-assist': orgAssistEn,
    },
    fr: {
      common: commonFr,
      flows: flowsFr,
      runs: runsFr,
      settings: settingsFr,
      admin: adminFr,
      assist: assistFr,
      errors: errorsFr,
      vault: vaultFr,
      auth: authFr,
      canvas: canvasFr,
      'flow-io': flowIoFr,
      platform: platformFr,
      'platform-connector-vendor-health': platformConnectorVendorHealthFr,
      'platform-cost-usage': platformCostUsageFr,
      'platform-queue-health': platformQueueHealthFr,
      'platform-webhook-deliverability': platformWebhookDeliverabilityFr,
      'template-picker': templatePickerFr,
      components: componentsFr,
      'assist-settings': assistSettingsFr,
      'org-assist': orgAssistFr,
    },
    es: {
      common: commonEs,
      flows: flowsEs,
      runs: runsEs,
      settings: settingsEs,
      admin: adminEs,
      assist: assistEs,
      errors: errorsEs,
      vault: vaultEs,
      auth: authEs,
      canvas: canvasEs,
      'flow-io': flowIoEs,
      platform: platformEs,
      'platform-connector-vendor-health': platformConnectorVendorHealthEs,
      'platform-cost-usage': platformCostUsageEs,
      'platform-queue-health': platformQueueHealthEs,
      'platform-webhook-deliverability': platformWebhookDeliverabilityEs,
      'template-picker': templatePickerEs,
      components: componentsEs,
      'assist-settings': assistSettingsEs,
      'org-assist': orgAssistEs,
    },
  },
  lng: normalizeLocale(savedLocale),
  fallbackLng: 'en',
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

export default i18n;
