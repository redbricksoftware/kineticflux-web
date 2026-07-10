import { IANAZone } from 'luxon';
import type { DateTime } from 'luxon';
import { DATE_PRESETS } from '@kineticflux/shared-dto/template-expressions/date-presets';

/** Shape of the NowFormatPane's controlled state (kept here, not in the
 * component file, so `NowFormatPane.tsx` exports only the component —
 * required by react-refresh/only-export-components). */
export interface NowFormatState {
  preset: string; // a DatePresetKey or 'custom'
  customPattern: string;
  zone: string;
}

/** Resolves the NowFormatPane's controlled state down to the format string
 * `buildNowExpression`/`formatDatePreview` expect: the custom pattern (trimmed)
 * when `preset === 'custom'`, otherwise the preset key itself. */
export function effectiveFormat(state: NowFormatState): string {
  return state.preset === 'custom' ? state.customPattern.trim() : state.preset;
}

/** Same escaping contract as buildExpression.ts (web-25-F1): `\` then `'`. */
function escapeArg(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Build the token the picker inserts for the reserved `now` ref. Every preset
 * — including `iso` with no zone — goes through the `date` filter (spec §9's
 * literal contract): bare `{{now}}` keeps milliseconds (`ctx.now` verbatim),
 * while `date('iso')` truncates to whole seconds, so the two are no longer
 * interchangeable and there is no shortcut to bare `{{now}}` here. Authors who
 * want the ms-bearing raw value can still type `{{now}}` by hand.
 */
export function buildNowExpression(format: string, zone: string): string {
  const trimmedZone = zone.trim();
  const zoneArg = trimmedZone ? `, '${escapeArg(trimmedZone)}'` : '';
  return `{{now | date('${escapeArg(format)}'${zoneArg})}}`;
}

/**
 * Browser-side live preview of the `date` filter. PREVIEW ONLY — never
 * authoritative. Mirrors the runner resolver's applyDateFilter
 * (runner/src/engine/template-expressions/resolver.ts) — web cannot import
 * the runner engine, so the preset semantics are duplicated here against the
 * same shared DATE_PRESETS constant. Returns null when the zone is invalid.
 */
export function formatDatePreview(format: string, zone: string, dt: DateTime): string | null {
  const effectiveZone = zone.trim() || 'UTC';
  if (!IANAZone.isValidZone(effectiveZone)) return null;
  const zoned = dt.setZone(effectiveZone);
  const preset = DATE_PRESETS[format];
  if (preset !== undefined) {
    switch (preset.kind) {
      case 'unix':
        return String(Math.floor(zoned.toSeconds()));
      case 'unixms':
        return String(zoned.toMillis());
      case 'iso':
        // Truncate to whole seconds FIRST — mirrors the runner resolver's
        // applyDateFilter iso case (runner/src/engine/template-expressions/
        // resolver.ts): suppressMilliseconds only omits an ALREADY-zero .SSS
        // segment, so a nonzero-ms `dt` would otherwise leak into the preview
        // (spec §14 amendments 1 & 3). Keep both truncations in sync.
        return zoned.set({ millisecond: 0 }).toISO({ suppressMilliseconds: true }) ?? '';
      case 'pattern':
        return zoned.toFormat(preset.pattern);
    }
  }
  return zoned.toFormat(format);
}

/**
 * True when `zone` (trimmed) is either empty (defaults to UTC at evaluation
 * time) or a valid IANA zone name. Used by the picker's Insert-button gating
 * so it doesn't need to construct a `DateTime` just to check zone validity.
 */
export function isValidPreviewZone(zone: string): boolean {
  const trimmed = zone.trim();
  return trimmed === '' || IANAZone.isValidZone(trimmed);
}
