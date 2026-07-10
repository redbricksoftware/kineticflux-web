import { DateTime } from 'luxon';
import { buildNowExpression, effectiveFormat, formatDatePreview, isValidPreviewZone } from './nowExpression';

describe('effectiveFormat', () => {
  it('returns the preset key as-is when preset is not "custom"', () => {
    expect(effectiveFormat({ preset: 'datestamp', customPattern: '', zone: '' })).toBe('datestamp');
  });
  it('returns the trimmed custom pattern when preset is "custom"', () => {
    expect(effectiveFormat({ preset: 'custom', customPattern: '  MMddyyyy  ', zone: '' })).toBe('MMddyyyy');
  });
  it('returns an empty string when preset is "custom" and the pattern is blank', () => {
    expect(effectiveFormat({ preset: 'custom', customPattern: '   ', zone: '' })).toBe('');
  });
});

describe('buildNowExpression', () => {
  it('emits a one-arg date filter for iso with no zone (no bare-{{now}} shortcut — see spec §14 amendment 3)', () => {
    expect(buildNowExpression('iso', '')).toBe("{{now | date('iso')}}");
  });
  it('emits a one-arg date filter for a preset', () => {
    expect(buildNowExpression('datestamp', '')).toBe("{{now | date('datestamp')}}");
  });
  it('emits a two-arg date filter with a zone (and keeps iso when zoned)', () => {
    expect(buildNowExpression('iso', 'America/New_York')).toBe("{{now | date('iso', 'America/New_York')}}");
    expect(buildNowExpression('yyyy-MM-dd', 'Europe/London')).toBe("{{now | date('yyyy-MM-dd', 'Europe/London')}}");
  });
  it('escapes quotes/backslashes in a custom pattern', () => {
    expect(buildNowExpression("h 'o''clock'", '')).toBe("{{now | date('h \\'o\\'\\'clock\\'')}}");
  });
});

describe('formatDatePreview', () => {
  const dt = DateTime.fromISO('2026-07-05T13:45:00.000Z', { setZone: true, zone: 'utc' });
  it('formats each preset like the runner resolver', () => {
    expect(formatDatePreview('iso', '', dt)).toBe('2026-07-05T13:45:00Z');
    expect(formatDatePreview('datestamp', '', dt)).toBe('20260705');
    expect(formatDatePreview('unix', '', dt)).toBe('1783259100');
    expect(formatDatePreview('unixms', '', dt)).toBe('1783259100000');
  });
  it('applies the zone (day boundary)', () => {
    const early = DateTime.fromISO('2026-07-05T02:00:00.000Z', { setZone: true, zone: 'utc' });
    expect(formatDatePreview('date', 'America/New_York', early)).toBe('2026-07-04');
  });
  it('iso preset truncates nonzero milliseconds to whole seconds (run-independent preview)', () => {
    const withMs = DateTime.fromISO('2026-07-05T13:45:00.123Z', { setZone: true, zone: 'utc' });
    expect(formatDatePreview('iso', '', withMs)).toBe('2026-07-05T13:45:00Z');
  });
  it('formats a raw pattern', () => {
    expect(formatDatePreview('MMddyyyy', '', dt)).toBe('07052026');
  });
  it('returns null for an invalid zone', () => {
    expect(formatDatePreview('date', 'Mars/Olympus', dt)).toBeNull();
  });
});

describe('isValidPreviewZone', () => {
  it('is true for an empty zone (defaults to UTC)', () => {
    expect(isValidPreviewZone('')).toBe(true);
  });
  it('is true for a zone that is only whitespace', () => {
    expect(isValidPreviewZone('   ')).toBe(true);
  });
  it('is true for a valid IANA zone', () => {
    expect(isValidPreviewZone('America/New_York')).toBe(true);
  });
  it('is false for an invalid zone', () => {
    expect(isValidPreviewZone('Nope/Nope')).toBe(false);
  });
});
