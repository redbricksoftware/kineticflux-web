import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ScheduleTriggerForm } from './ScheduleTriggerForm';

const SCHEDULE_MANIFEST: ComponentManifestDTO = {
  componentId: 'generic.schedule_trigger',
  vendor: 'generic',
  name: 'schedule_trigger',
  displayName: 'Schedule',
  description: 'Run on a recurring schedule.',
  icon: 'clock',
  category: ComponentCategoryENUM.TRIGGER,
  kind: ComponentKindENUM.TRIGGER,
  version: 2,
  changelog: [],
  inputs: [
    {
      type: InputTypeENUM.DROPDOWN,
      name: 'frequency',
      displayName: 'Frequency',
      options: ['seconds', 'minutes', 'hourly', 'daily', 'weekly', 'monthly'],
      value: 'daily',
      noHandle: true,
    },
    {
      type: InputTypeENUM.INTEGER,
      name: 'interval',
      displayName: 'Every N',
      value: 1,
      noHandle: true,
      advanced: true,
    },
    {
      type: InputTypeENUM.STRING,
      name: 'atTime',
      displayName: 'At time',
      value: '09:00',
      noHandle: true,
    },
    {
      type: InputTypeENUM.MULTISELECT,
      name: 'daysOfWeek',
      displayName: 'Days of week',
      options: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
      value: ['MON'],
      noHandle: true,
      advanced: true,
    },
    {
      type: InputTypeENUM.INTEGER,
      name: 'dayOfMonth',
      displayName: 'Day of month',
      value: 1,
      noHandle: true,
      advanced: true,
    },
    {
      type: InputTypeENUM.STRING,
      name: 'timezone',
      displayName: 'Timezone',
      value: 'UTC',
      noHandle: true,
    },
    {
      type: InputTypeENUM.DROPDOWN,
      name: 'overlapPolicy',
      displayName: 'If a previous run is still running',
      options: ['SKIP', 'ALLOW'],
      value: 'SKIP',
      noHandle: true,
    },
    {
      type: InputTypeENUM.DROPDOWN,
      name: 'priorityTier',
      displayName: 'Run priority',
      options: ['DEFAULT', 'HIGH', 'LOW'],
      value: 'DEFAULT',
      noHandle: true,
      advanced: true,
    },
  ],
  outputs: [],
};

describe('ScheduleTriggerForm', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders sentence-like controls for daily without mentioning cron, with summary and next 3 runs', () => {
    const onChange = vi.fn();
    const { container } = render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'daily', atTime: '09:00', timezone: 'America/New_York' }}
        onChange={onChange}
      />,
    );

    expect(container.textContent?.toLowerCase()).not.toContain('cron');
    expect(screen.getByText('Repeat')).toBeInTheDocument();
    expect(screen.getByTestId('schedule-at-time')).toHaveAttribute('type', 'time');
    expect(screen.getByTestId('schedule-at-time')).toHaveValue('09:00');
    expect(screen.queryByTestId('schedule-interval')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-day-MON')).not.toBeInTheDocument();
    expect(screen.queryByTestId('schedule-day-of-month')).not.toBeInTheDocument();

    expect(screen.getByTestId('schedule-summary')).toHaveTextContent(
      /Runs every day at 9:00\s?AM, New York time/i,
    );
    expect(screen.getByTestId('schedule-next-runs').querySelectorAll('li')).toHaveLength(3);

    fireEvent.change(screen.getByTestId('schedule-at-time'), { target: { value: '14:30' } });
    expect(onChange).toHaveBeenCalledWith('atTime', '14:30');
  });

  it('shows interval and uneven-interval warning for seconds/minutes/hourly and hides atTime', () => {
    const onChange = vi.fn();
    render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'minutes', interval: 45, timezone: 'UTC' }}
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('schedule-interval')).toHaveValue(45);
    expect(screen.queryByTestId('schedule-at-time')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /every 45 minutes evenly\. Use one of 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30\./,
    );
    expect(screen.queryByTestId('schedule-summary')).not.toBeInTheDocument();
  });

  it('supports weekly day buttons and Weekdays / Every day shortcuts', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'weekly', daysOfWeek: ['MON', 'WED'], atTime: '09:00', timezone: 'America/New_York' }}
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('schedule-day-MON')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('schedule-day-TUE')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('schedule-summary')).toHaveTextContent(/Runs every Mon, Wed at 9:00\s?AM, New York time/i);

    fireEvent.click(screen.getByTestId('schedule-day-FRI'));
    expect(onChange).toHaveBeenCalledWith('daysOfWeek', ['MON', 'WED', 'FRI']);

    fireEvent.click(screen.getByRole('button', { name: 'Weekdays' }));
    expect(onChange).toHaveBeenCalledWith('daysOfWeek', ['MON', 'TUE', 'WED', 'THU', 'FRI']);

    fireEvent.click(screen.getByRole('button', { name: 'Every day' }));
    expect(onChange).toHaveBeenCalledWith('daysOfWeek', ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

    rerender(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'weekly', daysOfWeek: [], atTime: '09:00', timezone: 'UTC' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/at least one day/i);
  });

  it('shows monthly day-of-month note for days 29–31 and validates out-of-range days', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'monthly', dayOfMonth: 15, atTime: '08:00', timezone: 'UTC' }}
        onChange={onChange}
      />,
    );

    expect(screen.queryByTestId('schedule-month-end-note')).not.toBeInTheDocument();

    rerender(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'monthly', dayOfMonth: 31, atTime: '08:00', timezone: 'UTC' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId('schedule-month-end-note')).toHaveTextContent(/fewer days.*skipped/i);

    rerender(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'monthly', dayOfMonth: 35, atTime: '08:00', timezone: 'UTC' }}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/1 to 31/i);
  });

  it('shows inline warning for an unknown stored timezone and allows searching valid zones', () => {
    const onChange = vi.fn();
    render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'daily', atTime: '09:00', timezone: 'Mars/Olympus' }}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/Mars\/Olympus is not a time zone/);
    expect(screen.queryByTestId('schedule-summary')).not.toBeInTheDocument();
  });

  it('keeps overlapPolicy and priorityTier out of the main form', () => {
    render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'daily', atTime: '09:00', timezone: 'UTC' }}
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText(/previous run is still running/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/run priority/i)).not.toBeInTheDocument();
  });

  it('hides impossible frequencies, auto-selects smallest valid interval, and warns on stored values below org minimum', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'daily', atTime: '09:00', timezone: 'UTC' }}
        minScheduleIntervalSeconds={900}
        onChange={onChange}
      />,
    );

    expect(screen.queryByRole('option', { name: 'every few seconds' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'every few minutes' })).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('schedule-frequency'), { target: { value: 'minutes' } });
    expect(onChange).toHaveBeenCalledWith('frequency', 'minutes');
    expect(onChange).toHaveBeenCalledWith('interval', 15);

    rerender(
      <ScheduleTriggerForm
        manifest={SCHEDULE_MANIFEST}
        data={{ frequency: 'seconds', interval: 10, timezone: 'UTC' }}
        minScheduleIntervalSeconds={900}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('option', { name: 'every few seconds' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 15 minutes between runs/i);
    expect(screen.queryByTestId('schedule-summary')).not.toBeInTheDocument();
  });
});
