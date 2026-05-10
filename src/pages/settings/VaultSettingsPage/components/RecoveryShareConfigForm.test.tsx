import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecoveryShareConfigForm } from './RecoveryShareConfigForm';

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
    const total = screen.getByLabelText(/totalShares/i); // matches key 'wizard.init.step3.totalShares'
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
});
