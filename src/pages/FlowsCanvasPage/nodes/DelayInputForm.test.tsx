import { useState } from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { DelayInputForm, MAX_DELAY_MS } from './DelayInputForm';
import { resetDelayUnitsForTests } from './delayUnitStore';

const DELAY_MANIFEST: ComponentManifestDTO = {
  componentId: 'core.delay',
  vendor: 'core',
  name: 'delay',
  displayName: 'Delay',
  description: 'Pause flow execution.',
  icon: 'clock',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 4,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.DROPDOWN, name: 'mode', displayName: 'Mode', options: ['duration', 'until'], value: 'duration' },
    { type: InputTypeENUM.INTEGER, name: 'durationMs', displayName: 'Duration (ms)' },
    { type: InputTypeENUM.STRING, name: 'untilIso', displayName: 'Until (ISO timestamp)' },
    { type: InputTypeENUM.DATA, name: 'passthrough', displayName: 'Passthrough' },
  ],
  outputs: [],
};

describe('DelayInputForm', () => {
  beforeEach(() => {
    resetDelayUnitsForTests();
  });

  it('shows duration with seconds/minutes unit stored as durationMs, hides untilIso, and states 15-minute limit', () => {
    const onChange = vi.fn();
    render(
      <DelayInputForm
        manifest={DELAY_MANIFEST}
        data={{ mode: 'duration', durationMs: 120_000 }}
        organizationId="org-1"
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('delay-duration-value')).toHaveValue('2');
    expect(screen.getByTestId('delay-duration-unit')).toHaveValue('minutes');
    expect(screen.queryByTestId('delay-until-input')).not.toBeInTheDocument();
    expect(screen.getByText(/15 minutes/i)).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('delay-duration-value'), { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledWith('durationMs', 180_000);

    fireEvent.change(screen.getByTestId('delay-duration-unit'), { target: { value: 'seconds' } });
    expect(onChange).toHaveBeenCalledWith('durationMs', 3_000);
  });

  it('preserves decimal text while typing key by key (0.05, 1.05, 1.5)', async () => {
    const user = userEvent.setup();
    const seen: unknown[] = [];

    function Harness() {
      const [data, setData] = useState<Record<string, unknown>>({ mode: 'duration', durationMs: 90_000 });
      return (
        <DelayInputForm
          nodeId="delay-dec"
          manifest={DELAY_MANIFEST}
          data={data}
          organizationId="org-1"
          onChange={(k, v) => {
            seen.push(v);
            setData((prev) => ({ ...prev, [k]: v }));
          }}
        />
      );
    }

    render(<Harness />);
    const input = screen.getByTestId('delay-duration-value');

    await user.clear(input);
    await user.type(input, '0.05');
    expect(input).toHaveValue('0.05');
    expect(seen.at(-1)).toBe(50);

    await user.clear(input);
    await user.type(input, '1.05');
    expect(input).toHaveValue('1.05');
    expect(seen.at(-1)).toBe(1050);

    await user.clear(input);
    await user.type(input, '1.5');
    expect(input).toHaveValue('1.5');
    expect(seen.at(-1)).toBe(1500);
  });

  it('keeps unit and value synchronized between canvas card and settings panel', async () => {
    const user = userEvent.setup();

    function DualHarness() {
      const [data, setData] = useState<Record<string, unknown>>({ mode: 'duration', durationMs: 90_000 });
      const handleChange = (k: string, v: unknown) => setData((prev) => ({ ...prev, [k]: v }));
      return (
        <div>
          <div data-testid="card">
            <DelayInputForm
              nodeId="delay-sync"
              manifest={DELAY_MANIFEST}
              data={data}
              organizationId="org-1"
              onChange={handleChange}
            />
          </div>
          <div data-testid="panel">
            <DelayInputForm
              nodeId="delay-sync"
              manifest={DELAY_MANIFEST}
              data={data}
              organizationId="org-1"
              onChange={handleChange}
            />
          </div>
        </div>
      );
    }

    render(<DualHarness />);
    const values = screen.getAllByTestId('delay-duration-value');
    const units = screen.getAllByTestId('delay-duration-unit');
    expect(values[0]).toHaveValue('90');
    expect(values[1]).toHaveValue('90');
    expect(units[0]).toHaveValue('seconds');
    expect(units[1]).toHaveValue('seconds');

    await user.selectOptions(units[0]!, 'minutes');
    await user.clear(values[0]!);
    await user.type(values[0]!, '20');

    expect(values[0]).toHaveValue('20');
    expect(values[1]).toHaveValue('20');
    expect(units[0]).toHaveValue('minutes');
    expect(units[1]).toHaveValue('minutes');
  });

  it('flags durations above 15 minutes inline', () => {
    render(
      <DelayInputForm
        manifest={DELAY_MANIFEST}
        data={{ mode: 'duration', durationMs: MAX_DELAY_MS + 1_000 }}
        organizationId="org-1"
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/cannot exceed 15 minutes/i);
  });

  it('shows datetime-local input for until mode and hides duration controls', () => {
    const onChange = vi.fn();
    render(
      <DelayInputForm
        manifest={DELAY_MANIFEST}
        data={{ mode: 'until', untilIso: '2026-06-15T14:30:00.000Z' }}
        organizationId="org-1"
        onChange={onChange}
      />,
    );

    expect(screen.queryByTestId('delay-duration-value')).not.toBeInTheDocument();
    const untilInput = screen.getByTestId('delay-until-input');
    expect(untilInput).toHaveAttribute('type', 'datetime-local');
    expect(screen.getByText(/15 minutes/i)).toBeInTheDocument();

    fireEvent.change(untilInput, { target: { value: '2026-06-15T15:45' } });
    expect(onChange).toHaveBeenCalledWith('untilIso', new Date('2026-06-15T15:45').toISOString());
  });
});
