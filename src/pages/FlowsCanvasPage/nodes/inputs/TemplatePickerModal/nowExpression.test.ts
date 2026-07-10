import { DateTime } from 'luxon';
import { buildNowExpression, formatDatePreview } from './nowExpression';

describe('buildNowExpression', () => {
  it('emits bare {{now}} for iso with no zone', () => {
    expect(buildNowExpression('iso', '')).toBe('{{now}}');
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
  it('formats a raw pattern', () => {
    expect(formatDatePreview('MMddyyyy', '', dt)).toBe('07052026');
  });
  it('returns null for an invalid zone', () => {
    expect(formatDatePreview('date', 'Mars/Olympus', dt)).toBeNull();
  });
});
