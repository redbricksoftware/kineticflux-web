import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BottomSheet } from './BottomSheet';

describe('BottomSheet', () => {
  it('renders nothing when closed', () => {
    render(<BottomSheet open={false} onClose={() => {}} title="x">body</BottomSheet>);
    expect(screen.queryByTestId('bottom-sheet')).toBeNull();
  });
  it('renders title + body when open and fires onClose', () => {
    const onClose = vi.fn();
    render(<BottomSheet open onClose={onClose} title="Hello" subtitle="sub">body</BottomSheet>);
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByText('sub')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalled();
  });
});
