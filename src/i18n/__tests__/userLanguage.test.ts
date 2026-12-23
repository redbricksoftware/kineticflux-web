import { beforeEach, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/auth/authStore';

// A module registry of its own, as in documentLang.test.ts: the real initI18n, and one subscription per test.
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});

async function start(preferredLanguage?: string | null) {
  const { default: i18n, initI18n } = await import('@/i18n');
  const { useAuthStore } = await import('@/auth/authStore');
  const { followLanguageOfUser } = await import('@/i18n/userLanguage');
  const user = (userId: string, language?: string | null) => useAuthStore.setState({ user: { userId, preferredLanguage: language } as AuthUser });
  await initI18n();
  if (preferredLanguage !== undefined) user('u1', preferredLanguage);
  await followLanguageOfUser();
  return { i18n, user };
}

it('starts in the language that the user saved on another browser (web-012-02)', async () => {
  const { i18n } = await start('fr');
  expect(i18n.language).toBe('fr');
  expect(localStorage.getItem('kf_locale')).toBeNull();
});

it.each([undefined, null])('keeps the language of this browser for a user who saved none (%s)', async (saved) => {
  localStorage.setItem('kf_locale', 'es');
  const { i18n, user } = await start();
  user('u1', saved);
  expect(i18n.language).toBe('es');
});

it('takes the language of who signs in on this page', async () => {
  const { i18n, user } = await start();
  user('u1', 'es');
  await vi.waitFor(() => expect(i18n.language).toBe('es'));
});

it('does not undo a choice that is not saved yet', async () => {
  const { i18n, user } = await start('fr');
  await i18n.changeLanguage('es');
  user('u1', 'fr'); // the answer to a refresh of the token
  await new Promise((r) => setTimeout(r, 0));
  expect(i18n.language).toBe('es');
});
