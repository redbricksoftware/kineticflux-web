import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecoveryShareConfigForm, type RecoveryConfigValue } from './RecoveryShareConfigForm';

describe('RecoveryShareConfigForm', () => {
  it('emits {threshold, totalShares, holderHints} when valid', async () => {
    const onChange = vi.fn();
    render(<RecoveryShareConfigForm value={{ threshold: 3, totalShares: 5, holderHints: ['', '', '', '', ''] }} onChange={onChange} />);
    const t = screen.getByLabelText(/threshold/i);
    await userEvent.clear(t);
    await userEvent.type(t, '2');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ threshold: 2 }));
  });

  it('grows holderHints when totalShares increases', async () => {
    const onChange = vi.fn();
    render(<RecoveryShareConfigForm value={{ threshold: 3, totalShares: 5, holderHints: ['','','','',''] }} onChange={onChange} />);
    const total = screen.getByLabelText(/total shares/i);
    await userEvent.clear(total);
    await userEvent.type(total, '7');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      totalShares: 7,
      holderHints: expect.arrayContaining(['', '', '', '', '', '', '']),
    }));
  });

  it('rejects threshold > totalShares', async () => {
    const onChange = vi.fn();
    render(<RecoveryShareConfigForm value={{ threshold: 3, totalShares: 5, holderHints: ['','','','',''] }} onChange={onChange} />);
    const t = screen.getByLabelText(/threshold/i);
    await userEvent.clear(t);
    await userEvent.type(t, '6');
    expect(screen.getByText(/threshold must be ≤ total|wizard\.init\.step3\.thresholdGtTotal/i)).toBeInTheDocument();
  });

  // PATTERN-RENDERSYNC: on first mount with data, raw fields show the prop value.
  it('populates threshold and totalShares inputs from value on first mount (render-sync)', () => {
    const onChange = vi.fn();
    render(
      <RecoveryShareConfigForm
        value={{ threshold: 4, totalShares: 7, holderHints: ['', '', '', '', '', '', ''] }}
        onChange={onChange}
      />,
    );
    expect((screen.getByLabelText(/threshold/i) as HTMLInputElement).value).toBe('4');
    expect((screen.getByLabelText(/total shares/i) as HTMLInputElement).value).toBe('7');
  });

  // PATTERN-RENDERSYNC: when the parent replaces the whole value reference, fields re-sync.
  it('re-syncs raw fields when parent provides a new value object reference', () => {
    const onChange = vi.fn();
    const initial: RecoveryConfigValue = { threshold: 3, totalShares: 5, holderHints: ['', '', '', '', ''] };
    const { rerender } = render(
      <RecoveryShareConfigForm value={initial} onChange={onChange} />,
    );
    expect((screen.getByLabelText(/threshold/i) as HTMLInputElement).value).toBe('3');

    // Simulate wizard stepping forward then back — parent passes a new object reference.
    const updated: RecoveryConfigValue = { threshold: 2, totalShares: 4, holderHints: ['', '', '', ''] };
    rerender(<RecoveryShareConfigForm value={updated} onChange={onChange} />);
    expect((screen.getByLabelText(/threshold/i) as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText(/total shares/i) as HTMLInputElement).value).toBe('4');
  });
});
