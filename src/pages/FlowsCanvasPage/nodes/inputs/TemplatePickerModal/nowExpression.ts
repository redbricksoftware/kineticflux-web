import { DateTime, IANAZone } from 'luxon';
import { DATE_PRESETS } from '@kineticflux/shared-dto/template-expressions/date-presets';

/** Same escaping contract as buildExpression.ts (web-25-F1): `\` then `'`. */
function escapeArg(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Build the token the picker inserts for the reserved `now` ref.
 * `iso` + no zone degrades to bare `{{now}}` (identical output, shorter token).
 */
export function buildNowExpression(format: string, zone: string): string {
  const trimmedZone = zone.trim();
  if (format === 'iso' && !trimmedZone) return '{{now}}';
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
        return zoned.toISO({ suppressMilliseconds: true }) ?? '';
      case 'pattern':
        return zoned.toFormat(preset.pattern);
    }
  }
  return zoned.toFormat(format);
}
