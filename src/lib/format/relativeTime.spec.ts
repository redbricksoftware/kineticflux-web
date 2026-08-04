import { describe, it, expect, afterEach } from 'vitest';
import type { TFunction } from 'i18next';
import i18n from '@/i18n';
import { formatRelativeTime } from './relativeTime';

// A minimal TFunction stand-in: the util only ever calls t('time.justNow').
// We delegate to the real i18n instance so locale-correct copy comes back.
const t = i18n.t.bind(i18n) as TFunction;

const NOW = Date.parse('2026-06-02T12:00:00.000Z');

describe('formatRelativeTime', () => {
  afterEach(() => {
    i18n.changeLanguage('en');
  });

  it('returns "just now" for sub-minute deltas (en)', () => {
    i18n.changeLanguage('en');
    expect(formatRelativeTime(NOW - 5_000, t, NOW)).toBe(t('time.justNow'));
    expect(formatRelativeTime(NOW - 59_000, t, NOW)).toBe(t('time.justNow'));
    // Exactly 60s is no longer "just now".
    expect(formatRelativeTime(NOW - 60_000, t, NOW)).not.toBe(t('time.justNow'));
  });

  it('formats minutes via Intl.RelativeTimeFormat (en)', () => {
    i18n.changeLanguage('en');
    expect(formatRelativeTime(NOW - 5 * 60_000, t, NOW)).toBe('5 minutes ago');
    expect(formatRelativeTime(NOW - 1 * 60_000, t, NOW)).toBe('1 minute ago');
  });

  it('formats hours (en)', () => {
    i18n.changeLanguage('en');
    expect(formatRelativeTime(NOW - 3 * 3_600_000, t, NOW)).toBe('3 hours ago');
  });

  it('formats days (en)', () => {
    i18n.changeLanguage('en');
    expect(formatRelativeTime(NOW - 2 * 86_400_000, t, NOW)).toBe('2 days ago');
  });

  it('picks larger units for weeks/months/years (en)', () => {
    i18n.changeLanguage('en');
    expect(formatRelativeTime(NOW - 14 * 86_400_000, t, NOW)).toBe('2 weeks ago');
    // 95 days / 30.44 ≈ 3.12 → 3 months (avg-month divisor, truncated).
    expect(formatRelativeTime(NOW - 95 * 86_400_000, t, NOW)).toBe('3 months ago');
    // 800 days / 365.25 ≈ 2.19 → 2 years.
    expect(formatRelativeTime(NOW - 800 * 86_400_000, t, NOW)).toBe('2 years ago');
  });

  it('accepts an ISO string input', () => {
    i18n.changeLanguage('en');
    const iso = new Date(NOW - 5 * 60_000).toISOString();
    expect(formatRelativeTime(iso, t, NOW)).toBe('5 minutes ago');
  });

  it('localizes output to the active locale (fr)', () => {
    i18n.changeLanguage('fr');
    // Intl.RelativeTimeFormat('fr') renders French copy.
    const out = formatRelativeTime(NOW - 5 * 60_000, t, NOW);
    expect(out).toBe(
      new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }).format(-5, 'minute'),
    );
    // Sanity: it is not the English string.
    expect(out).not.toBe('5 minutes ago');
  });

  it('uses the locale-correct "just now" copy (fr)', () => {
    i18n.changeLanguage('fr');
    expect(formatRelativeTime(NOW - 10_000, t, NOW)).toBe(t('time.justNow'));
  });

  // The Runs & Logs "Created" column rendered the literal string
  // "time.justNow" to users: LogsPage calls useTranslation(['runs', 'common']),
  // and react-i18next binds `t` to namespaces[0] only — the second entry is not
  // a fallback. Six namespaces' worth of call sites shared this bug. Guarded
  // here (at the single point that owns the key) rather than by copying the
  // string into each namespace's bundle.
  it('resolves "just now" through a t bound to a namespace that lacks the key', () => {
    i18n.changeLanguage('en');
    const runsT = i18n.getFixedT(null, 'runs') as TFunction;
    // Precondition: this is genuinely the broken binding — a bare lookup fails.
    expect(runsT('time.justNow')).toBe('time.justNow');

    expect(formatRelativeTime(NOW - 10_000, runsT, NOW)).toBe('just now');
    // And it is not silently falling back to the raw key.
    expect(formatRelativeTime(NOW - 10_000, runsT, NOW)).not.toBe('time.justNow');
  });
});
