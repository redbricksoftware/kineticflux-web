import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { DelayInputForm, MAX_DELAY_MS } from './DelayInputForm';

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

    expect(screen.getByTestId('delay-duration-value')).toHaveValue(2);
    expect(screen.getByTestId('delay-duration-unit')).toHaveValue('minutes');
    expect(screen.queryByTestId('delay-until-input')).not.toBeInTheDocument();
    expect(screen.getByText(/15 minutes/i)).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('delay-duration-value'), { target: { value: '3' } });
    expect(onChange).toHaveBeenCalledWith('durationMs', 180_000);

    fireEvent.change(screen.getByTestId('delay-duration-unit'), { target: { value: 'seconds' } });
    expect(onChange).toHaveBeenCalledWith('durationMs', 2_000);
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
