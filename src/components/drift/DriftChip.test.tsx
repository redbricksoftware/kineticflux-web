import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DriftChip } from './DriftChip';

describe('DriftChip', () => {
  it('shows the count for updates', () => {
    render(<DriftChip severity="updates" count={2} label="Updates" />);
    const chip = screen.getByTestId('drift-chip');
    expect(chip).toHaveAttribute('data-severity', 'updates');
    expect(chip).toHaveTextContent('Updates');
    expect(chip).toHaveTextContent('2');
  });
  it('shows the count for breaking', () => {
    render(<DriftChip severity="breaking" count={1} label="Breaking" />);
    expect(screen.getByTestId('drift-chip')).toHaveTextContent('1');
  });
  it('hides the count for publish-pending', () => {
    render(<DriftChip severity="publish-pending" count={3} label="Publish pending" />);
    const chip = screen.getByTestId('drift-chip');
    expect(chip).toHaveTextContent('Publish pending');
    expect(chip).not.toHaveTextContent('3');
  });
});
