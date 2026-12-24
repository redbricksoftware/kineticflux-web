import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TabInput } from './TabInput';

describe('TabInput', () => {
  it('says that a saved value is no longer offered (web-933-02)', () => {
    render(<TabInput options={['a', 'b']} value="gone" onChange={vi.fn()} />);
    expect(screen.getByText('“gone” is no longer offered. Choose another value.')).toBeInTheDocument();
  });
  it('renders one button per option, marks selected', () => {
    render(<TabInput options={['Top 20', 'All']} value="Top 20" onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Top 20' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  });
  it('emits the clicked option', () => {
    const onChange = vi.fn();
    render(<TabInput options={['Top 20', 'All']} value="Top 20" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(onChange).toHaveBeenCalledWith('All');
  });
});
