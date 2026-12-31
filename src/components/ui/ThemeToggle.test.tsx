import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeToggle } from './ThemeToggle';

describe('ThemeToggle keyboard navigation', () => {
  it('moves selection with ArrowRight and ArrowLeft keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<ThemeToggle value="light" onChange={onChange} />);

    const light = screen.getByRole('radio', { name: /light/i });
    light.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('dark');

    rerender(<ThemeToggle value="dark" onChange={onChange} />);
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('light');
  });
});
