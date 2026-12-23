import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecoveryShareConfigForm, type RecoveryConfigValue } from './RecoveryShareConfigForm';

import { ADD_SHARE_LIMITS, INIT_SHARE_LIMITS } from '../vaultConstants';

describe('RecoveryShareConfigForm', () => {
  it.each([
    ['init', INIT_SHARE_LIMITS, '1', '5', /threshold must be a whole number from 2 to 20/],
    ['init', INIT_SHARE_LIMITS, '3', '25', /total must be a whole number from 2 to 20/],
    ['added', ADD_SHARE_LIMITS, '11', '10', /threshold must be a whole number from 2 to 10/],
    ['added', ADD_SHARE_LIMITS, '2', '2', /total must be a whole number from 3 to 10/],
    ['added', ADD_SHARE_LIMITS, '3', '99999999', /total must be a whole number from 3 to 10/],
  ])('says what svc takes, and renders no more hints than that: %s shares %s of %s (web-059-07)', async (_what, limits, threshold, total, text) => {
    const onChange = vi.fn();
    const onValidityChange = vi.fn();
    render(<RecoveryShareConfigForm limits={limits} value={{ threshold: 3, totalShares: 5, holderHints: ['', '', '', '', ''] }} onChange={onChange} onValidityChange={onValidityChange} />);
    fireEvent.change(screen.getByLabelText(/threshold/i), { target: { value: threshold } });
    fireEvent.change(screen.getByLabelText(/total shares/i), { target: { value: total } });
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    expect(onValidityChange).toHaveBeenLastCalledWith(false);
    expect(screen.getAllByLabelText(/holder hint/i).length).toBeLessThanOrEqual(10);
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ totalShares: Number(total), threshold: Number(threshold) }));
  });

  it('emits {threshold, totalShares, holderHints} when valid', async () => {
    const onChange = vi.fn();
    render(<RecoveryShareConfigForm limits={INIT_SHARE_LIMITS} value={{ threshold: 3, totalShares: 5, holderHints: ['', '', '', '', ''] }} onChange={onChange} />);
    const t = screen.getByLabelText(/threshold/i);
    await userEvent.clear(t);
    await userEvent.type(t, '2');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ threshold: 2 }));
  });

  it('grows holderHints when totalShares increases', async () => {
    const onChange = vi.fn();
    render(<RecoveryShareConfigForm limits={INIT_SHARE_LIMITS} value={{ threshold: 3, totalShares: 5, holderHints: ['','','','',''] }} onChange={onChange} />);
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
    render(<RecoveryShareConfigForm limits={INIT_SHARE_LIMITS} value={{ threshold: 3, totalShares: 5, holderHints: ['','','','',''] }} onChange={onChange} />);
    const t = screen.getByLabelText(/threshold/i);
    await userEvent.clear(t);
    await userEvent.type(t, '6');
    expect(screen.getByText(/threshold must be ≤ total|wizard\.init\.step3\.thresholdGtTotal/i)).toBeInTheDocument();
  });

  // PATTERN-RENDERSYNC: on first mount with data, raw fields show the prop value.
  it('populates threshold and totalShares inputs from value on first mount (render-sync)', () => {
    const onChange = vi.fn();
    render(
      <RecoveryShareConfigForm limits={INIT_SHARE_LIMITS}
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
      <RecoveryShareConfigForm limits={INIT_SHARE_LIMITS} value={initial} onChange={onChange} />,
    );
    expect((screen.getByLabelText(/threshold/i) as HTMLInputElement).value).toBe('3');

    // Simulate wizard stepping forward then back — parent passes a new object reference.
    const updated: RecoveryConfigValue = { threshold: 2, totalShares: 4, holderHints: ['', '', '', ''] };
    rerender(<RecoveryShareConfigForm limits={INIT_SHARE_LIMITS} value={updated} onChange={onChange} />);
    expect((screen.getByLabelText(/threshold/i) as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText(/total shares/i) as HTMLInputElement).value).toBe('4');
  });
});
