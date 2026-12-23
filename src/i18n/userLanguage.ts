import i18n, { normalizeLocale } from './index';
import { useAuthStore } from '@/auth/authStore';

/**
 * Shows the app in the language that the user saved in their profile, on every browser
 * (web-012-02). `kf_locale` stays what was chosen on this browser, for the pages before the login
 * and for a user without a saved language.
 *
 * Follows changes of what svc says only: a language chosen here is on the screen before it is saved.
 * Resolves when the language of the present user is loaded.
 */
export async function followLanguageOfUser(): Promise<void> {
  const languageOf = ({ user }: ReturnType<typeof useAuthStore.getState>) => user?.preferredLanguage;
  const show = async (language: string | null | undefined): Promise<void> => {
    if (language && normalizeLocale(language) !== i18n.language) await i18n.changeLanguage(normalizeLocale(language));
  };
  useAuthStore.subscribe((now, before) => {
    if (now.user?.userId !== before.user?.userId || languageOf(now) !== languageOf(before)) void show(languageOf(now));
  });
  await show(languageOf(useAuthStore.getState()));
}
