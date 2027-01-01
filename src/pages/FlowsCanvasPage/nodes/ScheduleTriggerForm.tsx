import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DateTime } from 'luxon';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { Combobox, ComboboxLabel, ComboboxOption, Input, Select } from '@/components/ui';
import { withDefaults } from '../canvasHelpers';
import {
  EVERY_DAY_SHORTCUT,
  SCHEDULE_FREQUENCIES,
  WEEKDAY_ORDER,
  WEEKDAYS_SHORTCUT,
  computeNextScheduleRuns,
  formatTimezoneOption,
  getSupportedTimezones,
  hasScheduleErrors,
  maxPossibleIntervalSeconds,
  normalizeDaysOfWeek,
  normalizeFrequency,
  normalizeTimeForInput,
  parseTimeParts,
  sameWeekdaySet,
  smallestValidInterval,
  timezoneCityName,
  validateSchedule,
  type ScheduleFrequency,
  type ScheduleWeekday,
} from './scheduleUtils';

interface ScheduleTriggerFormProps {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  errors?: ReadonlyMap<string, string>;
  readOnly?: boolean;
  minScheduleIntervalSeconds?: number;
  onChange: (inputName: string, value: unknown) => void;
}

const SHORT_DAY_KEY: Record<ScheduleWeekday, string> = {
  MON: 'schedule.dayShort.MON',
  TUE: 'schedule.dayShort.TUE',
  WED: 'schedule.dayShort.WED',
  THU: 'schedule.dayShort.THU',
  FRI: 'schedule.dayShort.FRI',
  SAT: 'schedule.dayShort.SAT',
  SUN: 'schedule.dayShort.SUN',
};

const FULL_DAY_KEY: Record<ScheduleWeekday, string> = {
  MON: 'schedule.dayFull.MON',
  TUE: 'schedule.dayFull.TUE',
  WED: 'schedule.dayFull.WED',
  THU: 'schedule.dayFull.THU',
  FRI: 'schedule.dayFull.FRI',
  SAT: 'schedule.dayFull.SAT',
  SUN: 'schedule.dayFull.SUN',
};

function matchesTimezoneQuery(tz: string, query: string): boolean {
  const normalizedQuery = query.trim().toLowerCase().replace(/_/g, ' ');
  if (!normalizedQuery) return true;
  const hay = `${timezoneCityName(tz)} ${tz}`.toLowerCase().replace(/_/g, ' ');
  return hay.includes(normalizedQuery);
}

export function ScheduleTriggerForm({
  manifest,
  data,
  errors,
  readOnly = false,
  minScheduleIntervalSeconds,
  onChange,
}: ScheduleTriggerFormProps) {
  const { t, i18n } = useTranslation('canvas');
  const merged = useMemo(() => withDefaults(manifest.inputs, data), [manifest.inputs, data]);

  const frequency: ScheduleFrequency = normalizeFrequency(merged.frequency);
  const rawInterval = merged.interval ?? 1;
  const intervalNum = Number(rawInterval);
  const intervalInputValue =
    rawInterval === '' || rawInterval === null || rawInterval === undefined ? '' : String(rawInterval);

  const rawDayOfMonth = merged.dayOfMonth ?? 1;
  const domNum = Number(rawDayOfMonth);
  const domInputValue =
    rawDayOfMonth === '' || rawDayOfMonth === null || rawDayOfMonth === undefined ? '' : String(rawDayOfMonth);

  const selectedDays = normalizeDaysOfWeek(merged.daysOfWeek);
  const atTimeRaw = merged.atTime;
  const timeInputValue = normalizeTimeForInput(atTimeRaw);
  const timezone = typeof merged.timezone === 'string' && merged.timezone.trim() ? merged.timezone.trim() : 'UTC';

  const scheduleOptions = useMemo(
    () => (minScheduleIntervalSeconds !== undefined ? { minIntervalSeconds: minScheduleIntervalSeconds } : undefined),
    [minScheduleIntervalSeconds],
  );
  const validation = useMemo(() => validateSchedule(merged, scheduleOptions), [merged, scheduleOptions]);
  const invalid = hasScheduleErrors(validation);

  const frequencyOptions = useMemo(
    () =>
      SCHEDULE_FREQUENCIES.filter(
        (freq) =>
          freq === frequency ||
          minScheduleIntervalSeconds === undefined ||
          maxPossibleIntervalSeconds(freq) >= minScheduleIntervalSeconds,
      ),
    [frequency, minScheduleIntervalSeconds],
  );

  const timezoneOptions = useMemo(() => {
    const base = getSupportedTimezones();
    if (timezone && !base.includes(timezone)) {
      return [timezone, ...base];
    }
    return base;
  }, [timezone]);

  const nextRuns = useMemo(
    () => (invalid ? [] : computeNextScheduleRuns(merged, 3, new Date(), scheduleOptions)),
    [invalid, merged, scheduleOptions],
  );

  const locale = i18n.language || 'en';
  const isSubDaily = frequency === 'seconds' || frequency === 'minutes' || frequency === 'hourly';
  const needsAtTime = frequency === 'daily' || frequency === 'weekly' || frequency === 'monthly';
  const isWeekdays = sameWeekdaySet(selectedDays, WEEKDAYS_SHORTCUT);
  const isEveryDay = sameWeekdaySet(selectedDays, EVERY_DAY_SHORTCUT);
  const showMonthEndNote =
    frequency === 'monthly' && Number.isInteger(domNum) && domNum >= 29 && domNum <= 31;

  const zoneDisplay = timezoneCityName(timezone);

  const formattedTime = useMemo(() => {
    const parts = parseTimeParts(atTimeRaw, '09:00');
    if (!parts) return typeof atTimeRaw === 'string' ? atTimeRaw : '09:00';
    try {
      const sample = DateTime.fromObject({ year: 2026, month: 6, day: 15, hour: parts.hour, minute: parts.minute }, { zone: 'UTC' });
      return new Intl.DateTimeFormat(locale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'UTC',
      }).format(sample.toJSDate());
    } catch {
      return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
    }
  }, [atTimeRaw, locale]);

  const summaryText = useMemo(() => {
    if (invalid) return null;
    if (frequency === 'daily') {
      return t('schedule.summary.daily', { time: formattedTime, zone: zoneDisplay });
    }
    if (frequency === 'weekly') {
      if (isWeekdays) {
        return t('schedule.summary.weekdays', { time: formattedTime, zone: zoneDisplay });
      }
      if (isEveryDay) {
        return t('schedule.summary.daily', { time: formattedTime, zone: zoneDisplay });
      }
      const daysLabel = selectedDays.map((d) => t(SHORT_DAY_KEY[d])).join(', ');
      return t('schedule.summary.weekly', { days: daysLabel, time: formattedTime, zone: zoneDisplay });
    }
    if (frequency === 'monthly') {
      return t('schedule.summary.monthly', { day: domNum, time: formattedTime, zone: zoneDisplay });
    }
    const safeInterval = Number.isInteger(intervalNum) && intervalNum >= 1 ? intervalNum : 1;
    if (frequency === 'hourly') {
      const parts = parseTimeParts(data.atTime, '00:00');
      const minute = parts?.minute ?? 0;
      if (minute > 0) {
        return t('schedule.summary.hourlyAtMinute', {
          count: safeInterval,
          minute: String(minute).padStart(2, '0'),
          zone: zoneDisplay,
        });
      }
      return t('schedule.summary.hourly', { count: safeInterval, zone: zoneDisplay });
    }
    if (frequency === 'minutes') {
      return t('schedule.summary.minutes', { count: safeInterval, zone: zoneDisplay });
    }
    return t('schedule.summary.seconds', { count: safeInterval, zone: zoneDisplay });
  }, [invalid, frequency, formattedTime, zoneDisplay, isWeekdays, isEveryDay, selectedDays, domNum, intervalNum, data.atTime, t]);

  const runFormatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...(frequency === 'seconds' ? { second: '2-digit' } : {}),
        timeZone: timezone,
        timeZoneName: 'short',
      });
    } catch {
      return null;
    }
  }, [locale, frequency, timezone]);

  function handleFrequencyChange(next: ScheduleFrequency) {
    onChange('frequency', next);
    if (
      minScheduleIntervalSeconds !== undefined &&
      (next === 'seconds' || next === 'minutes' || next === 'hourly')
    ) {
      const unitSeconds = next === 'seconds' ? 1 : next === 'minutes' ? 60 : 3600;
      const current = Number(merged.interval ?? 1);
      if (!Number.isInteger(current) || current < 1 || current * unitSeconds < minScheduleIntervalSeconds) {
        const minValid = smallestValidInterval(next, minScheduleIntervalSeconds);
        if (minValid !== null) {
          onChange('interval', minValid);
        }
      }
    }
  }

  function handleToggleDay(day: ScheduleWeekday) {
    if (readOnly) return;
    const exists = selectedDays.includes(day);
    const next = exists
      ? selectedDays.filter((d) => d !== day)
      : WEEKDAY_ORDER.filter((d) => d === day || selectedDays.includes(d));
    onChange('daysOfWeek', next);
  }

  function handleIntervalChange(raw: string) {
    if (raw === '') {
      onChange('interval', '');
      return;
    }
    const parsed = Number(raw);
    onChange('interval', Number.isFinite(parsed) ? parsed : raw);
  }

  function handleDayOfMonthChange(raw: string) {
    if (raw === '') {
      onChange('dayOfMonth', '');
      return;
    }
    const parsed = Number(raw);
    onChange('dayOfMonth', Number.isFinite(parsed) ? parsed : raw);
  }

  const intervalErrorText =
    errors?.get('interval') ?? (validation.intervalError ? t('schedule.error.invalidInterval') : undefined);
  const belowMinErrorText = validation.belowMinInterval
    ? (() => {
        const s = validation.belowMinInterval.minIntervalSeconds;
        if (s % 3600 === 0 && s >= 3600) return t('schedule.error.belowMinimum.hours', { count: s / 3600 });
        if (s % 60 === 0 && s >= 60) return t('schedule.error.belowMinimum.minutes', { count: s / 60 });
        return t('schedule.error.belowMinimum.seconds', { count: s });
      })()
    : undefined;
  const unevenWarningText = validation.unevenInterval
    ? t(`input.unevenInterval.${validation.unevenInterval.unit}`, validation.unevenInterval)
    : undefined;
  const atTimeErrorText =
    errors?.get('atTime') ??
    (validation.atTimeError !== undefined
      ? validation.atTimeError === ''
        ? t('schedule.error.timeRequired')
        : t('input.invalidTime', { time: validation.atTimeError })
      : undefined);
  const daysErrorText =
    errors?.get('daysOfWeek') ?? (validation.daysOfWeekError ? t('schedule.error.selectDay') : undefined);
  const dayOfMonthErrorText =
    errors?.get('dayOfMonth') ?? (validation.dayOfMonthError ? t('schedule.error.invalidDayOfMonth') : undefined);
  const timezoneErrorText =
    errors?.get('timezone') ??
    (validation.timezoneError ? t('input.unknownZone', { zone: validation.timezoneError }) : undefined);

  return (
    <div
      data-input-form
      data-testid="schedule-trigger-form"
      className="flex flex-col gap-2.5 px-2.5 py-2 border-b border-border"
    >
      {/* Sentence-like repeat & frequency controls */}
      <div className="flex flex-col gap-2 text-xs text-fg">
        <div
          data-input-row
          data-input-name="frequency"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="text-muted-fg">{t('schedule.repeat')}</span>
          <Select
            aria-label={t('schedule.frequencyAria')}
            data-testid="schedule-frequency"
            value={frequency}
            disabled={readOnly}
            onChange={(e) => handleFrequencyChange(e.target.value as ScheduleFrequency)}
            className="nodrag nowheel w-auto min-w-[8.5rem]"
          >
            {frequencyOptions.map((freq) => (
              <option key={freq} value={freq}>
                {t(`schedule.freq.${freq}`)}
              </option>
            ))}
          </Select>
        </div>

        {/* Interval for seconds / minutes / hourly */}
        {isSubDaily && (
          <div data-input-row data-input-name="interval" className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="shrink-0 text-muted-fg">{t('schedule.every')}</span>
              <div className="nodrag nowheel w-16 shrink-0">
                <Input
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  aria-label={t('schedule.intervalAria')}
                  data-testid="schedule-interval"
                  value={intervalInputValue}
                  disabled={readOnly}
                  invalid={Boolean(intervalErrorText || belowMinErrorText)}
                  onChange={(e) => handleIntervalChange(e.target.value)}
                />
              </div>
              <span className="shrink-0 text-muted-fg">
                {t(`schedule.unit.${frequency}`, {
                  count: Number.isInteger(intervalNum) && intervalNum >= 1 ? intervalNum : 2,
                })}
              </span>
            </div>
            {intervalErrorText && (
              <p role="alert" className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                {intervalErrorText}
              </p>
            )}
            {belowMinErrorText && (
              <p role="alert" className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                {belowMinErrorText}
              </p>
            )}
            {unevenWarningText && (
              <p role="status" className="text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                {unevenWarningText}
              </p>
            )}
          </div>
        )}

        {/* Day buttons & shortcuts for weekly */}
        {frequency === 'weekly' && (
          <div data-input-row data-input-name="daysOfWeek" className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-muted-fg">{t('schedule.on')}</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => onChange('daysOfWeek', [...WEEKDAYS_SHORTCUT])}
                  className={[
                    'nodrag rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                    isWeekdays
                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
                      : 'bg-muted text-muted-fg hover:text-fg',
                  ].join(' ')}
                >
                  {t('schedule.shortcut.weekdays')}
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => onChange('daysOfWeek', [...EVERY_DAY_SHORTCUT])}
                  className={[
                    'nodrag rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                    isEveryDay
                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200'
                      : 'bg-muted text-muted-fg hover:text-fg',
                  ].join(' ')}
                >
                  {t('schedule.shortcut.everyDay')}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('schedule.daysAria')}>
              {WEEKDAY_ORDER.map((day) => {
                const active = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={active}
                    aria-label={t(FULL_DAY_KEY[day])}
                    disabled={readOnly}
                    data-testid={`schedule-day-${day}`}
                    onClick={() => handleToggleDay(day)}
                    className={[
                      'nodrag min-w-[2.1rem] rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                      active
                        ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500'
                        : 'border border-border bg-card-bg text-fg hover:bg-muted',
                      readOnly ? 'cursor-not-allowed opacity-60' : '',
                    ].join(' ')}
                  >
                    {t(SHORT_DAY_KEY[day])}
                  </button>
                );
              })}
            </div>
            {daysErrorText && (
              <p role="alert" className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                {daysErrorText}
              </p>
            )}
          </div>
        )}

        {/* Day of month for monthly */}
        {frequency === 'monthly' && (
          <div data-input-row data-input-name="dayOfMonth" className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="shrink-0 text-muted-fg">{t('schedule.onDay')}</span>
              <div className="nodrag nowheel w-16 shrink-0">
                <Input
                  type="number"
                  min={1}
                  max={31}
                  step={1}
                  inputMode="numeric"
                  aria-label={t('schedule.dayOfMonthAria')}
                  data-testid="schedule-day-of-month"
                  value={domInputValue}
                  disabled={readOnly}
                  invalid={Boolean(dayOfMonthErrorText)}
                  onChange={(e) => handleDayOfMonthChange(e.target.value)}
                />
              </div>
            </div>
            {showMonthEndNote && (
              <p data-testid="schedule-month-end-note" className="text-[11px] leading-snug text-muted-fg">
                {t('schedule.monthEndNote')}
              </p>
            )}
            {dayOfMonthErrorText && (
              <p role="alert" className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                {dayOfMonthErrorText}
              </p>
            )}
          </div>
        )}

        {/* Native time picker for daily / weekly / monthly */}
        {needsAtTime && (
          <div data-input-row data-input-name="atTime" className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-fg">{t('schedule.at')}</span>
              <input
                type="time"
                aria-label={t('schedule.atTimeAria')}
                data-testid="schedule-at-time"
                value={timeInputValue}
                disabled={readOnly}
                aria-invalid={Boolean(atTimeErrorText)}
                onChange={(e) => onChange('atTime', e.target.value)}
                className={[
                  'nodrag nowheel rounded-lg border px-2.5 py-1.5 text-sm/6 sm:text-xs/5',
                  'bg-transparent text-zinc-950 dark:bg-white/5 dark:text-white dark:scheme-dark',
                  'focus:outline-none focus:ring-2 focus:ring-blue-500',
                  atTimeErrorText
                    ? 'border-red-500 dark:border-red-500'
                    : 'border-zinc-950/10 hover:border-zinc-950/20 dark:border-white/10 dark:hover:border-white/20',
                  readOnly ? 'cursor-not-allowed opacity-60' : '',
                ].join(' ')}
              />
            </div>
            {atTimeErrorText && (
              <p role="alert" className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                {atTimeErrorText}
              </p>
            )}
          </div>
        )}

        {/* Searchable timezone picker */}
        <div data-input-row data-input-name="timezone" className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted-fg">{t('schedule.in')}</span>
            <div className="nodrag nowheel min-w-[10rem] flex-1">
              <Combobox<string>
                options={timezoneOptions}
                value={timezone}
                onChange={(next) => {
                  if (next) onChange('timezone', next);
                }}
                displayValue={(val) => (val ? formatTimezoneOption(val) : '')}
                filter={matchesTimezoneQuery}
                aria-label={t('schedule.timezoneAria')}
                placeholder={t('schedule.timezonePlaceholder')}
                disabled={readOnly}
                invalid={Boolean(timezoneErrorText)}
              >
                {(tz) => (
                  <ComboboxOption value={tz}>
                    <ComboboxLabel>{formatTimezoneOption(tz)}</ComboboxLabel>
                  </ComboboxOption>
                )}
              </Combobox>
            </div>
          </div>
          {timezoneErrorText && (
            <p role="status" className="text-[11px] leading-snug text-amber-700 dark:text-amber-400">
              {timezoneErrorText}
            </p>
          )}
        </div>
      </div>

      {/* Plain-language summary + next 3 runs */}
      {summaryText && (
        <div
          data-testid="schedule-summary"
          className="rounded-md border border-border bg-muted/50 px-2.5 py-2 text-[11px] leading-snug text-fg"
        >
          <p className="font-medium">{summaryText}</p>
          {nextRuns.length > 0 && runFormatter && (
            <div className="mt-1.5">
              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-fg">
                {t('schedule.nextRuns')}
              </p>
              <ol data-testid="schedule-next-runs" className="mt-0.5 space-y-0.5 text-muted-fg tabular-nums">
                {nextRuns.map((dt) => {
                  const iso = dt.toUTC().toISO() ?? String(dt.toMillis());
                  return <li key={iso}>{runFormatter.format(dt.toJSDate())}</li>;
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
