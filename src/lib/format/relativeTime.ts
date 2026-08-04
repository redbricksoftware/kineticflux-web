import type { TFunction } from 'i18next';
import i18n from '@/i18n';

/**
 * Ordered unit thresholds for {@link formatRelativeTime}. Each entry maps an
 * `Intl.RelativeTimeFormat` unit to the number of milliseconds in one of that
 * unit. We walk from largest to smallest and pick the first unit whose
 * magnitude is >= 1, so a 90-day delta renders "3 months ago" rather than
 * "90 days ago". Months/years use the conventional 30.44 / 365.25-day averages
 * so the boundaries line up with what a human would say.
 */
const UNIT_MS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365.25 * 86_400_000],
  ['month', 30.44 * 86_400_000],
  ['week', 7 * 86_400_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** Deltas strictly smaller than this (in ms) render as "just now". */
const JUST_NOW_MS = 60_000;

/**
 * Format a past (or future) timestamp as a localized, human-relative string
 * (e.g. "5 minutes ago", "il y a 5 minutes", "in 2 days").
 *
 * - `tsMsOrIso` — the instant to describe, as epoch milliseconds or an ISO
 *   string.
 * - `t` — used only for the `< 60s` "just now" copy (`common:time.justNow`),
 *   which is hand-authored per locale rather than emitted by `Intl`.
 * - `now` — override for the reference instant (defaults to `Date.now()`);
 *   primarily for deterministic tests.
 *
 * The locale is read from the live app i18n instance (`i18n.language`) so the
 * output always tracks the user's current language, including the relative
 * phrasing that `Intl.RelativeTimeFormat` localizes for us.
 */
export function formatRelativeTime(
  tsMsOrIso: number | string,
  t: TFunction,
  now: number = Date.now(),
): string {
  const ts = typeof tsMsOrIso === 'number' ? tsMsOrIso : Date.parse(tsMsOrIso);
  if (Number.isNaN(ts)) {
    return typeof tsMsOrIso === 'string' ? tsMsOrIso : String(tsMsOrIso);
  }

  const deltaMs = ts - now;
  if (Math.abs(deltaMs) < JUST_NOW_MS) {
    // Resolve against `common` EXPLICITLY rather than whatever namespace the
    // caller's `t` happens to be bound to.
    //
    // react-i18next binds `useTranslation(['runs', 'common'])` to namespaces[0]
    // ONLY — the second entry is not a fallback unless `nsMode: 'fallback'` is
    // set (useTranslation.js: `nsMode === 'fallback' ? namespaces : namespaces[0]`).
    // So every caller bound to a namespace that lacks this key rendered the raw
    // string "time.justNow" to users: Runs & Logs and Run Inspect (`runs`), the
    // save-as-template overwrite dialog (`flows`), agent + connector cards
    // (`settings`), MCP clients (`mcp-servers`) and deleted flows (`admin`).
    // Only `canvas` and `notifications` were unaffected, because each had
    // previously copied the key into its own bundle to work around this.
    //
    // `common` is a CORE namespace (resourceLoader.CORE_NAMESPACES), loaded
    // before first paint in every locale, so this always resolves — and new
    // call sites can't reintroduce the bug by picking a namespace.
    return t('time.justNow', { ns: 'common' });
  }

  const locale = i18n.language || 'en';
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  for (const [unit, unitMs] of UNIT_MS) {
    const value = deltaMs / unitMs;
    if (Math.abs(value) >= 1) {
      // Round toward zero so e.g. 1.9 hours renders "1 hour", matching how a
      // human reads a partially-elapsed unit.
      return rtf.format(Math.trunc(value), unit);
    }
  }

  // Sub-minute non-"just now" values are unreachable (guarded above), but keep
  // a minute-granularity fallback for type-completeness.
  return rtf.format(Math.trunc(deltaMs / 60_000), 'minute');
}
