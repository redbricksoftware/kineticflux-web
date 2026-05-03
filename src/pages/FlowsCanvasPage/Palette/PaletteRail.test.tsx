import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaletteRail } from './PaletteRail';

describe('PaletteRail', () => {
  it('calls onToggle when + is clicked', () => {
    const onToggle = vi.fn();
    render(<PaletteRail isOpen={false} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: /add component|toggle palette/i }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('reflects the open state via aria-pressed', () => {
    const { rerender } = render(<PaletteRail isOpen={false} onToggle={() => {}} />);
    expect(screen.getByRole('button', { name: /add component|toggle palette/i })).toHaveAttribute('aria-pressed', 'false');
    rerender(<PaletteRail isOpen onToggle={() => {}} />);
    expect(screen.getByRole('button', { name: /add component|toggle palette/i })).toHaveAttribute('aria-pressed', 'true');
  });
});
