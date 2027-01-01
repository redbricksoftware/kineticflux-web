import { DateTime } from 'luxon';
import { unevenIntervalOf } from './unevenInterval';

export type ScheduleFrequency = 'seconds' | 'minutes' | 'hourly' | 'daily' | 'weekly' | 'monthly';
export type ScheduleWeekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export const SCHEDULE_FREQUENCIES: readonly ScheduleFrequency[] = [
  'seconds',
  'minutes',
  'hourly',
  'daily',
  'weekly',
  'monthly',
];

export const DEFAULT_MIN_SCHEDULE_INTERVAL_SECONDS = 900;

/** Largest even interval (in seconds) each frequency can express without wrapping its field. */
export function maxPossibleIntervalSeconds(frequency: ScheduleFrequency): number {
  switch (frequency) {
    case 'seconds':
      return 30;
    case 'minutes':
      return 30 * 60;
    case 'hourly':
      return 12 * 3600;
    case 'daily':
      return 86400;
    case 'weekly':
      return 7 * 86400;
    case 'monthly':
      return 31 * 86400;
  }
}

/** Smallest even cron-field divisor for `frequency` whose gap in seconds meets `minIntervalSeconds`. */
export function smallestValidInterval(
  frequency: 'seconds' | 'minutes' | 'hourly',
  minIntervalSeconds: number,
): number | null {
  const unitSeconds = frequency === 'seconds' ? 1 : frequency === 'minutes' ? 60 : 3600;
  const slots = frequency === 'hourly' ? 24 : 60;
  for (let n = 1; n < slots; n += 1) {
    if (slots % n === 0 && n * unitSeconds >= minIntervalSeconds) {
      return n;
    }
  }
  return null;
}

const WEEKDAY_INDEX: Readonly<Record<ScheduleWeekday, number>> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

/** Smallest gap in seconds between consecutive fires of a valid schedule. */
export function scheduleGapSeconds(data: Record<string, unknown>): number | null {
  const frequency = normalizeFrequency(data.frequency);
  if (frequency === 'seconds') return Math.max(1, Math.floor(Number(data.interval ?? 1)));
  if (frequency === 'minutes') return Math.max(1, Math.floor(Number(data.interval ?? 1))) * 60;
  if (frequency === 'hourly') return Math.max(1, Math.floor(Number(data.interval ?? 1))) * 3600;
  if (frequency === 'daily') return 86400;
  if (frequency === 'weekly') {
    const days = normalizeDaysOfWeek(data.daysOfWeek);
    if (days.length === 0) return null;
    if (days.length === 1) return 7 * 86400;
    const indices = days.map((d) => WEEKDAY_INDEX[d]).sort((a, b) => a - b);
    let minDays = 7;
    for (let i = 0; i < indices.length; i += 1) {
      const next = i + 1 < indices.length ? indices[i + 1]! : indices[0]! + 7;
      minDays = Math.min(minDays, next - indices[i]!);
    }
    return minDays * 86400;
  }
  return 28 * 86400;
}

export const WEEKDAY_ORDER: readonly ScheduleWeekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const WEEKDAYS_SHORTCUT: readonly ScheduleWeekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
export const EVERY_DAY_SHORTCUT: readonly ScheduleWeekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

const LUXON_WEEKDAY_TO_SCHEDULE: Readonly<Record<number, ScheduleWeekday>> = {
  1: 'MON',
  2: 'TUE',
  3: 'WED',
  4: 'THU',
  5: 'FRI',
  6: 'SAT',
  7: 'SUN',
};

const FALLBACK_TIMEZONES: readonly string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Zurich',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Europe/Athens',
  'Europe/Istanbul',
  'Africa/Johannesburg',
  'Africa/Cairo',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Perth',
  'Australia/Sydney',
  'Pacific/Auckland',
];

let cachedTimezones: string[] | null = null;

/** Returns the browser's IANA timezone, falling back to UTC if unavailable or invalid. */
export function getBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && DateTime.local().setZone(tz).isValid) {
      return tz;
    }
  } catch {
    // Ignore Intl errors in restricted environments.
  }
  return 'UTC';
}

/** Cached list of supported IANA timezones, always including UTC. */
export function getSupportedTimezones(): string[] {
  if (cachedTimezones) return cachedTimezones;
  let zones: string[];
  try {
    const intlWithSupported = Intl as typeof Intl & {
      supportedValuesOf?: (key: string) => string[];
    };
    const raw = intlWithSupported.supportedValuesOf?.('timeZone');
    zones = raw && raw.length > 0 ? [...raw] : [...FALLBACK_TIMEZONES];
  } catch {
    zones = [...FALLBACK_TIMEZONES];
  }
  if (!zones.includes('UTC')) {
    zones.unshift('UTC');
  }
  cachedTimezones = zones;
  return cachedTimezones;
}

/** Friendly city/label extracted from an IANA timezone name (e.g. "America/New_York" -> "New York"). */
export function timezoneCityName(tz: string): string {
  const trimmed = tz.trim();
  if (!trimmed || trimmed === 'UTC') return 'UTC';
  const lastSlash = trimmed.lastIndexOf('/');
  const segment = lastSlash >= 0 ? trimmed.slice(lastSlash + 1) : trimmed;
  return segment.replace(/_/g, ' ');
}

/** Option label shown inside the searchable timezone picker. */
export function formatTimezoneOption(tz: string): string {
  const trimmed = tz.trim();
  if (!trimmed || trimmed === 'UTC') return 'UTC';
  const city = timezoneCityName(trimmed);
  if (city === trimmed) return trimmed;
  return `${city} (${trimmed})`;
}

/** The name of a time zone that does not exist. Blank is treated as UTC. */
export function unknownZoneOf(value: unknown): string | undefined {
  const zone = typeof value === 'string' ? value.trim() : '';
  try {
    if (zone) new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return undefined;
  } catch {
    return zone;
  }
}

/** An HH:mm time string outside 00:00–23:59 or malformed. */
export function invalidTimeOf(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const m = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!m) return trimmed;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return trimmed;
  return undefined;
}

/** Parses an HH:mm (or H:mm) string into hour/minute; returns null if malformed. */
export function parseTimeParts(value: unknown, fallback = '09:00'): { hour: number; minute: number } | null {
  const raw = value === undefined ? fallback : value;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/** Zero-pads a valid H:mm or HH:mm string to HH:mm for `<input type="time">` without mutating stored data. */
export function normalizeTimeForInput(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const m = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!m) return '';
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return '';
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function normalizeFrequency(value: unknown): ScheduleFrequency {
  if (typeof value === 'string' && (SCHEDULE_FREQUENCIES as readonly string[]).includes(value)) {
    return value as ScheduleFrequency;
  }
  return 'daily';
}

export function normalizeDaysOfWeek(value: unknown): ScheduleWeekday[] {
  if (Array.isArray(value)) {
    const valid = value.filter(
      (d): d is ScheduleWeekday => typeof d === 'string' && (WEEKDAY_ORDER as readonly string[]).includes(d),
    );
    // Preserve explicit empty array so validation catches it.
    if (value.length === 0) return [];
    const set = new Set(valid);
    return WEEKDAY_ORDER.filter((d) => set.has(d));
  }
  return ['MON'];
}

export function sameWeekdaySet(a: readonly ScheduleWeekday[], b: readonly ScheduleWeekday[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((d) => setA.has(d));
}

export interface ScheduleValidation {
  intervalError?: 'invalid';
  unevenInterval?: { unit: string; interval: number; even: string };
  belowMinInterval?: { gapSeconds: number; minIntervalSeconds: number };
  atTimeError?: string;
  daysOfWeekError?: 'empty';
  dayOfMonthError?: 'invalid';
  timezoneError?: string;
}

export function hasScheduleErrors(validation: ScheduleValidation): boolean {
  return Boolean(
    validation.intervalError ||
      validation.unevenInterval ||
      validation.belowMinInterval ||
      validation.atTimeError !== undefined ||
      validation.daysOfWeekError ||
      validation.dayOfMonthError ||
      validation.timezoneError,
  );
}

/** Validates schedule fields inline before publishing. */
export function validateSchedule(
  data: Record<string, unknown>,
  options?: { minIntervalSeconds?: number },
): ScheduleValidation {
  const frequency = normalizeFrequency(data.frequency);
  const result: ScheduleValidation = {};

  if (frequency === 'seconds' || frequency === 'minutes' || frequency === 'hourly') {
    const rawInterval = data.interval ?? 1;
    const num = typeof rawInterval === 'string' && rawInterval.trim() === '' ? NaN : Number(rawInterval);
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
      result.intervalError = 'invalid';
    } else {
      const uneven = unevenIntervalOf({ ...data, frequency, interval: num });
      if (uneven) result.unevenInterval = uneven;
    }
  }

  if (frequency === 'daily' || frequency === 'weekly' || frequency === 'monthly') {
    const rawTime = data.atTime;
    if (typeof rawTime === 'string' && rawTime.trim() === '') {
      result.atTimeError = '';
    } else {
      const badTime = invalidTimeOf(rawTime);
      if (badTime !== undefined) result.atTimeError = badTime;
    }
  }

  if (frequency === 'weekly') {
    if (Array.isArray(data.daysOfWeek) && data.daysOfWeek.length === 0) {
      result.daysOfWeekError = 'empty';
    }
  }

  if (frequency === 'monthly') {
    const rawDom = data.dayOfMonth ?? 1;
    const dom = typeof rawDom === 'string' && rawDom.trim() === '' ? NaN : Number(rawDom);
    if (!Number.isFinite(dom) || !Number.isInteger(dom) || dom < 1 || dom > 31) {
      result.dayOfMonthError = 'invalid';
    }
  }

  const badZone = unknownZoneOf(data.timezone);
  if (badZone !== undefined) {
    result.timezoneError = badZone;
  }

  const minSeconds = options?.minIntervalSeconds;
  if (minSeconds && minSeconds > 0 && !result.intervalError && !result.unevenInterval && !result.daysOfWeekError) {
    const gap = scheduleGapSeconds({ ...data, frequency });
    if (gap !== null && gap < minSeconds) {
      result.belowMinInterval = { gapSeconds: gap, minIntervalSeconds: minSeconds };
    }
  }

  return result;
}

/**
 * Resolves a local wall-clock date/time in `tz` matching the backend's
 * cron-parser semantics on DST transitions:
 * - Spring-forward nonexistent time (e.g. 02:30 on 2026-03-08 in New York):
 *   Luxon shifts forward to 03:30 EDT (07:30Z), matching cron-parser.
 * - Fall-back ambiguous time (e.g. 01:30 on 2026-11-01 in New York):
 *   Luxon defaults to the later standard-time occurrence (06:30Z), while
 *   cron-parser fires on the FIRST (DST) occurrence (05:30Z). Check one hour
 *   earlier and prefer it when it has the exact same wall-clock fields.
 */
export function resolveWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  tz: string,
): DateTime {
  const dt = DateTime.fromObject({ year, month, day, hour, minute, second, millisecond: 0 }, { zone: tz });
  if (!dt.isValid) return dt;
  const earlier = dt.minus({ hours: 1 });
  if (
    earlier.isValid &&
    earlier.year === dt.year &&
    earlier.month === dt.month &&
    earlier.day === dt.day &&
    earlier.hour === dt.hour &&
    earlier.minute === dt.minute &&
    earlier.second === dt.second &&
    earlier.offset !== dt.offset
  ) {
    return earlier;
  }
  return dt;
}

/**
 * Computes the next `count` scheduled fire times strictly after `from`
 * matching the backend's schedule evaluation (including both DST transitions
 * and skipping shorter months for days 29–31).
 */
export function computeNextScheduleRuns(
  data: Record<string, unknown>,
  count = 3,
  from: Date = new Date(),
  options?: { minIntervalSeconds?: number },
): DateTime[] {
  if (count <= 0) return [];
  const validation = validateSchedule(data, options);
  if (hasScheduleErrors(validation)) return [];

  const frequency = normalizeFrequency(data.frequency);
  const tz = (typeof data.timezone === 'string' && data.timezone.trim()) || 'UTC';
  const fromMs = from.getTime();
  const interval = Math.max(1, Math.floor(Number(data.interval ?? 1)));
  const results: DateTime[] = [];

  if (frequency === 'seconds') {
    let dt = DateTime.fromJSDate(from, { zone: tz }).startOf('second').plus({ seconds: 1 });
    let guard = 0;
    while (results.length < count && guard < 10_000) {
      guard += 1;
      if (dt.second % interval === 0 && dt.toMillis() > fromMs) {
        results.push(dt);
      }
      dt = dt.plus({ seconds: 1 });
    }
    return results;
  }

  if (frequency === 'minutes') {
    let dt = DateTime.fromJSDate(from, { zone: tz }).startOf('minute').plus({ minutes: 1 });
    let guard = 0;
    while (results.length < count && guard < 10_000) {
      guard += 1;
      if (dt.minute % interval === 0 && dt.toMillis() > fromMs) {
        results.push(dt);
      }
      dt = dt.plus({ minutes: 1 });
    }
    return results;
  }

  if (frequency === 'hourly') {
    const time = parseTimeParts(data.atTime, '00:00');
    const minute = time?.minute ?? 0;

    if (interval === 1) {
      let dt = DateTime.fromJSDate(from, { zone: tz }).startOf('minute').plus({ minutes: 1 });
      let guard = 0;
      while (dt.minute !== minute && guard < 120) {
        guard += 1;
        dt = dt.plus({ minutes: 1 });
      }
      while (results.length < count && guard < 1000) {
        guard += 1;
        if (dt.toMillis() > fromMs) {
          results.push(dt);
        }
        dt = dt.plus({ hours: 1 });
      }
      return results;
    }

    let day = DateTime.fromJSDate(from, { zone: tz }).startOf('day');
    for (let d = 0; d < 366 && results.length < count; d += 1) {
      for (let hour = 0; hour < 24 && results.length < count; hour += interval) {
        const candidate = resolveWallTime(day.year, day.month, day.day, hour, minute, 0, tz);
        if (candidate.isValid && candidate.toMillis() > fromMs) {
          results.push(candidate);
        }
      }
      day = DateTime.fromObject({ year: day.year, month: day.month, day: day.day }, { zone: tz }).plus({ days: 1 });
    }
    return results;
  }

  const time = parseTimeParts(data.atTime, '09:00');
  if (!time) return [];

  if (frequency === 'daily') {
    let day = DateTime.fromJSDate(from, { zone: tz });
    for (let d = 0; d < 366 && results.length < count; d += 1) {
      const candidate = resolveWallTime(day.year, day.month, day.day, time.hour, time.minute, 0, tz);
      if (candidate.isValid && candidate.toMillis() > fromMs) {
        results.push(candidate);
      }
      day = DateTime.fromObject({ year: day.year, month: day.month, day: day.day, hour: 12 }, { zone: tz }).plus({
        days: 1,
      });
    }
    return results;
  }

  if (frequency === 'weekly') {
    const selectedDays = new Set(normalizeDaysOfWeek(data.daysOfWeek));
    if (selectedDays.size === 0) return [];
    let day = DateTime.fromJSDate(from, { zone: tz });
    for (let d = 0; d < 366 && results.length < count; d += 1) {
      const weekdayName = LUXON_WEEKDAY_TO_SCHEDULE[day.weekday];
      if (weekdayName && selectedDays.has(weekdayName)) {
        const candidate = resolveWallTime(day.year, day.month, day.day, time.hour, time.minute, 0, tz);
        if (candidate.isValid && candidate.toMillis() > fromMs) {
          results.push(candidate);
        }
      }
      day = DateTime.fromObject({ year: day.year, month: day.month, day: day.day, hour: 12 }, { zone: tz }).plus({
        days: 1,
      });
    }
    return results;
  }

  // monthly — skip months with fewer days than dayOfMonth (matches cron-parser).
  const dayOfMonth = Math.floor(Number(data.dayOfMonth ?? 1));
  if (dayOfMonth < 1 || dayOfMonth > 31) return [];
  const start = DateTime.fromJSDate(from, { zone: tz });
  let year = start.year;
  let month = start.month;
  for (let i = 0; i < 60 && results.length < count; i += 1) {
    const probe = DateTime.fromObject({ year, month, day: 1 }, { zone: tz });
    if (probe.daysInMonth !== undefined && dayOfMonth <= probe.daysInMonth) {
      const candidate = resolveWallTime(year, month, dayOfMonth, time.hour, time.minute, 0, tz);
      if (candidate.isValid && candidate.toMillis() > fromMs) {
        results.push(candidate);
      }
    }
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return results;
}
