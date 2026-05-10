import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareCollectorList } from './ShareCollectorList';

describe('ShareCollectorList', () => {
  it('renders one input per minShares and grows up to maxShares', async () => {
    const onChange = vi.fn();
    render(<ShareCollectorList minShares={3} maxShares={5} value={['', '', '']} onChange={onChange} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: /add another share/i }));
    expect(onChange).toHaveBeenLastCalledWith(['', '', '', '']);
  });

  it('disables Add when at maxShares', async () => {
    const onChange = vi.fn();
    render(<ShareCollectorList minShares={3} maxShares={3} value={['', '', '']} onChange={onChange} />);
    expect(screen.getByRole('button', { name: /add another share/i })).toBeDisabled();
  });
});
