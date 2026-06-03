import { useTranslation } from 'react-i18next';
import { useUpdateProfile } from '@/api/auth/useUpdateProfile';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { SUPPORTED_LOCALES, type LocaleCode } from '@/i18n';

const LOCALE_LABEL_KEYS: Record<LocaleCode, string> = {
  en: 'language.english',
  fr: 'language.french',
  es: 'language.spanish',
};

interface LanguageSwitcherProps {
  compact?: boolean;
}

export function LanguageSwitcher({ compact = false }: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation();
  const updateProfile = useUpdateProfile();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const pushAlert = useAlertStore((s) => s.push);

  const currentCode = ((SUPPORTED_LOCALES as readonly string[]).includes(
    i18n.language,
  )
    ? i18n.language
    : 'en') as LocaleCode;

  async function handleChange(code: LocaleCode) {
    localStorage.setItem('kf_locale', code);
    await i18n.changeLanguage(code);
    if (isAuthenticated) {
      updateProfile.mutate(
        { preferredLanguage: code },
        {
          onError: (err) => {
            pushAlert({
              variant: 'error',
              title: messageFor(err, t),
            });
          },
        },
      );
    }
  }

  if (compact) {
    return (
      <select
        value={currentCode}
        onChange={(e) => void handleChange(e.target.value as LocaleCode)}
        aria-label={t('label.language')}
        className="rounded border border-border bg-transparent px-1.5 py-0.5 text-xs text-fg focus:outline-none focus:ring-1 focus:ring-ring"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {code.toUpperCase()}
          </option>
        ))}
      </select>
    );
  }

  return (
    <select
      value={currentCode}
      onChange={(e) => void handleChange(e.target.value as LocaleCode)}
      aria-label={t('label.preferredLanguage')}
      className="w-full rounded border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-ring"
    >
      {SUPPORTED_LOCALES.map((code) => (
        <option key={code} value={code}>
          {t(LOCALE_LABEL_KEYS[code])}
        </option>
      ))}
    </select>
  );
}
