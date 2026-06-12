import { describe, it, expect } from 'vitest';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18n from 'i18next';

describe('i18n infrastructure', () => {
  it('initializes without error', () => {
    // setupI18nForTests is called in test/setup.ts, so i18n is already initialized here.
    expect(i18n.isInitialized).toBe(true);
  });

  it('returns the key as the value when the key does not exist in any loaded namespace (key passthrough)', () => {
    // Note: setupI18nForTests() loads the FULL real English resource bundle, not
    // empty resources. The assertion passes because 'foo.bar' is not a real key
    // in any loaded namespace, so i18next falls through to its key-passthrough
    // fallback (returns the key path as the translation value).
    expect(i18n.t('foo.bar')).toBe('foo.bar');
  });

  it('setupI18nForTests is idempotent — does not throw on repeated calls', () => {
    expect(() => setupI18nForTests()).not.toThrow();
    expect(() => setupI18nForTests()).not.toThrow();
  });
});
