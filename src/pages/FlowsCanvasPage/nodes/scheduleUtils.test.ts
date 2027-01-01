import { describe, it, expect } from 'vitest';
import {
  computeNextScheduleRuns,
  formatTimezoneOption,
  getBrowserTimezone,
  getSupportedTimezones,
  invalidTimeOf,
  maxPossibleIntervalSeconds,
  normalizeTimeForInput,
  scheduleGapSeconds,
  smallestValidInterval,
  timezoneCityName,
  unknownZoneOf,
  validateSchedule,
} from './scheduleUtils';

function toIso(data: Record<string, unknown>, from: string, count = 3): (string | null)[] {
  return computeNextScheduleRuns(data, count, new Date(from)).map((dt) => dt.toUTC().toISO());
}

describe('scheduleUtils — DST transitions match backend cron-parser', () => {
  it('daily 02:30 across America/New_York spring-forward (2026-03-08)', () => {
    expect(
      toIso(
        { frequency: 'daily', atTime: '02:30', timezone: 'America/New_York' },
        '2026-03-08T06:00:00.000Z',
      ),
    ).toEqual([
      '2026-03-08T07:30:00.000Z',
      '2026-03-09T06:30:00.000Z',
      '2026-03-10T06:30:00.000Z',
    ]);
  });

  it('daily 01:30 across America/New_York fall-back (2026-11-01) picks the first (EDT) occurrence', () => {
    expect(
      toIso(
        { frequency: 'daily', atTime: '01:30', timezone: 'America/New_York' },
        '2026-11-01T04:30:00.000Z',
      ),
    ).toEqual([
      '2026-11-01T05:30:00.000Z',
      '2026-11-02T06:30:00.000Z',
      '2026-11-03T06:30:00.000Z',
    ]);
  });

  it('daily 01:30 after first fall-back occurrence (05:31Z) advances to the next day', () => {
    expect(
      toIso(
        { frequency: 'daily', atTime: '01:30', timezone: 'America/New_York' },
        '2026-11-01T05:31:00.000Z',
      ),
    ).toEqual([
      '2026-11-02T06:30:00.000Z',
      '2026-11-03T06:30:00.000Z',
      '2026-11-04T06:30:00.000Z',
    ]);
  });

  it('hourly every 1h and 2h across spring-forward', () => {
    expect(
      toIso(
        { frequency: 'hourly', interval: 1, atTime: '00:00', timezone: 'America/New_York' },
        '2026-03-08T05:30:00.000Z',
      ),
    ).toEqual([
      '2026-03-08T06:00:00.000Z',
      '2026-03-08T07:00:00.000Z',
      '2026-03-08T08:00:00.000Z',
    ]);
    expect(
      toIso(
        { frequency: 'hourly', interval: 2, atTime: '00:00', timezone: 'America/New_York' },
        '2026-03-08T05:30:00.000Z',
      ),
    ).toEqual([
      '2026-03-08T07:00:00.000Z',
      '2026-03-08T08:00:00.000Z',
      '2026-03-08T10:00:00.000Z',
    ]);
  });

  it('hourly every 1h and 2h across fall-back', () => {
    expect(
      toIso(
        { frequency: 'hourly', interval: 1, atTime: '00:00', timezone: 'America/New_York' },
        '2026-11-01T04:30:00.000Z',
      ),
    ).toEqual([
      '2026-11-01T05:00:00.000Z',
      '2026-11-01T06:00:00.000Z',
      '2026-11-01T07:00:00.000Z',
    ]);
    expect(
      toIso(
        { frequency: 'hourly', interval: 2, atTime: '00:00', timezone: 'America/New_York' },
        '2026-11-01T04:30:00.000Z',
      ),
    ).toEqual([
      '2026-11-01T07:00:00.000Z',
      '2026-11-01T09:00:00.000Z',
      '2026-11-01T11:00:00.000Z',
    ]);
  });

  it('minutes every 30m and seconds every 15s across DST transitions', () => {
    expect(
      toIso(
        { frequency: 'minutes', interval: 30, timezone: 'America/New_York' },
        '2026-03-08T06:15:00.000Z',
      ),
    ).toEqual([
      '2026-03-08T06:30:00.000Z',
      '2026-03-08T07:00:00.000Z',
      '2026-03-08T07:30:00.000Z',
    ]);
    expect(
      toIso(
        { frequency: 'minutes', interval: 30, timezone: 'America/New_York' },
        '2026-11-01T04:45:00.000Z',
      ),
    ).toEqual([
      '2026-11-01T05:00:00.000Z',
      '2026-11-01T05:30:00.000Z',
      '2026-11-01T06:00:00.000Z',
    ]);
    expect(
      toIso(
        { frequency: 'seconds', interval: 15, timezone: 'America/New_York' },
        '2026-11-01T05:59:40.000Z',
      ),
    ).toEqual([
      '2026-11-01T05:59:45.000Z',
      '2026-11-01T06:00:00.000Z',
      '2026-11-01T06:00:15.000Z',
    ]);
  });

  it('weekly SUN 02:30 across spring-forward', () => {
    expect(
      toIso(
        { frequency: 'weekly', daysOfWeek: ['SUN'], atTime: '02:30', timezone: 'America/New_York' },
        '2026-03-08T06:00:00.000Z',
      ),
    ).toEqual([
      '2026-03-08T07:30:00.000Z',
      '2026-03-15T06:30:00.000Z',
      '2026-03-22T06:30:00.000Z',
    ]);
  });
});

describe('scheduleUtils — monthly 29–31 skipping shorter months', () => {
  it('skips months with fewer than 31 days', () => {
    expect(
      toIso(
        { frequency: 'monthly', dayOfMonth: 31, atTime: '09:00', timezone: 'America/New_York' },
        '2026-01-31T15:00:00.000Z',
      ),
    ).toEqual([
      '2026-03-31T13:00:00.000Z',
      '2026-05-31T13:00:00.000Z',
      '2026-07-31T13:00:00.000Z',
    ]);
  });

  it('skips February on day 29 in non-leap year 2026, includes it in leap year 2028', () => {
    expect(
      toIso(
        { frequency: 'monthly', dayOfMonth: 29, atTime: '09:00', timezone: 'America/New_York' },
        '2026-01-29T15:00:00.000Z',
      ),
    ).toEqual([
      '2026-03-29T13:00:00.000Z',
      '2026-04-29T13:00:00.000Z',
      '2026-05-29T13:00:00.000Z',
    ]);
    expect(
      toIso(
        { frequency: 'monthly', dayOfMonth: 29, atTime: '09:00', timezone: 'America/New_York' },
        '2028-01-29T15:00:00.000Z',
      ),
    ).toEqual([
      '2028-02-29T14:00:00.000Z',
      '2028-03-29T13:00:00.000Z',
      '2028-04-29T13:00:00.000Z',
    ]);
  });
});

describe('scheduleUtils — validation and helpers', () => {
  it('flags invalid zone, time, uneven interval, empty daysOfWeek, and out-of-range dayOfMonth', () => {
    expect(unknownZoneOf('Mars/Olympus')).toBe('Mars/Olympus');
    expect(unknownZoneOf('  ')).toBeUndefined();
    expect(unknownZoneOf('Europe/Berlin')).toBeUndefined();

    expect(invalidTimeOf('99:99')).toBe('99:99');
    expect(invalidTimeOf('9:00')).toBeUndefined();
    expect(normalizeTimeForInput('9:00')).toBe('09:00');
    expect(normalizeTimeForInput('bad')).toBe('');

    expect(validateSchedule({ frequency: 'minutes', interval: 45 }).unevenInterval?.interval).toBe(45);
    expect(computeNextScheduleRuns({ frequency: 'minutes', interval: 45 })).toEqual([]);
    expect(validateSchedule({ frequency: 'hourly', interval: 0 }).intervalError).toBe('invalid');
    expect(validateSchedule({ frequency: 'weekly', daysOfWeek: [] }).daysOfWeekError).toBe('empty');
    expect(validateSchedule({ frequency: 'monthly', dayOfMonth: 32 }).dayOfMonthError).toBe('invalid');
    expect(validateSchedule({ frequency: 'daily', atTime: '' }).atTimeError).toBe('');
    expect(validateSchedule({ frequency: 'daily', timezone: 'Mars/Olympus' }).timezoneError).toBe('Mars/Olympus');
  });

  it('formats timezone labels and always includes UTC in supported list', () => {
    expect(timezoneCityName('America/New_York')).toBe('New York');
    expect(timezoneCityName('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(formatTimezoneOption('America/New_York')).toBe('New York (America/New_York)');
    expect(formatTimezoneOption('UTC')).toBe('UTC');
    expect(getSupportedTimezones()).toContain('UTC');
    expect(typeof getBrowserTimezone()).toBe('string');
  });

  it('enforces organization minimum schedule interval', () => {
    expect(maxPossibleIntervalSeconds('seconds')).toBe(30);
    expect(maxPossibleIntervalSeconds('minutes')).toBe(1800);
    expect(smallestValidInterval('seconds', 900)).toBeNull();
    expect(smallestValidInterval('minutes', 900)).toBe(15);
    expect(smallestValidInterval('hourly', 900)).toBe(1);
    expect(scheduleGapSeconds({ frequency: 'minutes', interval: 10 })).toBe(600);
    expect(scheduleGapSeconds({ frequency: 'weekly', daysOfWeek: ['MON', 'WED'] })).toBe(2 * 86400);

    expect(
      validateSchedule({ frequency: 'minutes', interval: 5 }, { minIntervalSeconds: 900 }).belowMinInterval,
    ).toEqual({ gapSeconds: 300, minIntervalSeconds: 900 });
    expect(
      computeNextScheduleRuns({ frequency: 'minutes', interval: 5 }, 3, new Date('2026-06-15T12:00:00Z'), {
        minIntervalSeconds: 900,
      }),
    ).toEqual([]);
    expect(
      validateSchedule({ frequency: 'minutes', interval: 15 }, { minIntervalSeconds: 900 }).belowMinInterval,
    ).toBeUndefined();
  });
});
