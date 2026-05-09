import { useTranslation } from 'react-i18next';
import { useUpdateProfile } from '@/api/auth/useUpdateProfile';
import { useAuthStore } from '@/auth/authStore';

const SUPPORTED_LOCALES = [
  { code: 'en', label: 'English' },
  // { code: 'es', label: 'Español' },  // uncomment in Phase 5
] as const;

type LocaleCode = (typeof SUPPORTED_LOCALES)[number]['code'];

interface LanguageSwitcherProps {
  compact?: boolean;
}

/**
 * Language switcher for Topbar (compact) and ProfilePage (full).
 *
 * Persistence strategy (Phase 1):
 *  - localStorage ('kf_locale') is the source of truth; instant, no round-trip.
 *  - If the user is authenticated, also PATCHes preferredLanguage in the background
 *    (fire-and-forget, no spinner) so cross-device sync is possible in a future spec.
 */
export function LanguageSwitcher({ compact = false }: LanguageSwitcherProps) {
  const { i18n } = useTranslation();
  const updateProfile = useUpdateProfile();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const currentCode = (i18n.language as LocaleCode) ?? 'en';

  function handleChange(code: LocaleCode) {
    localStorage.setItem('kf_locale', code);
    i18n.changeLanguage(code);
    if (isAuthenticated) {
      // Fire-and-forget — no await, no error display; secondary sync only.
      updateProfile.mutate({ preferredLanguage: code });
    }
  }

  if (compact) {
    return (
      <select
        value={currentCode}
        onChange={(e) => handleChange(e.target.value as LocaleCode)}
        aria-label="Language"
        className="rounded border border-border bg-transparent px-1.5 py-0.5 text-xs text-fg focus:outline-none focus:ring-1 focus:ring-ring"
      >
        {SUPPORTED_LOCALES.map(({ code }) => (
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
      onChange={(e) => handleChange(e.target.value as LocaleCode)}
      aria-label="Preferred language"
      className="w-full rounded border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-ring"
    >
      {SUPPORTED_LOCALES.map(({ code, label }) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  );
}
