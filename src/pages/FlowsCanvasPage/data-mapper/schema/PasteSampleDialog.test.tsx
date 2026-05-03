import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PasteSampleDialog } from './PasteSampleDialog';

describe('PasteSampleDialog', () => {
  it('rejects invalid JSON', () => {
    const onAccept = vi.fn();
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('paste-sample-textarea'), {
      target: { value: '{invalid' },
    });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('infers schema and emits SchemaConfigDTO on accept', () => {
    const onAccept = vi.fn();
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('paste-sample-textarea'), {
      target: { value: '{"name": "John"}' },
    });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(onAccept).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'sample',
        data: { name: 'John' },
        inferred: expect.objectContaining({ kind: 'object' }),
      }),
    );
  });

  it('resets text and error when dialog closes', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <PasteSampleDialog open onOpenChange={onOpenChange} onAccept={vi.fn()} />
    );
    const ta = screen.getByTestId('paste-sample-textarea') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '{invalid' } });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();

    // Close via the wrapped handler (e.g., Escape, overlay, Cancel button).
    // We trigger the handler by firing a Cancel click — Radix's Dialog.Close
    // calls onOpenChange(false).
    fireEvent.click(screen.getByText('Cancel'));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Re-open and verify state is fresh.
    rerender(<PasteSampleDialog open onOpenChange={onOpenChange} onAccept={vi.fn()} />);
    expect(screen.queryByText(/Invalid JSON/)).not.toBeInTheDocument();
    expect((screen.getByTestId('paste-sample-textarea') as HTMLTextAreaElement).value).toBe('');
  });

  it('clears error message on next keystroke after a failed parse', () => {
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    const ta = screen.getByTestId('paste-sample-textarea');
    fireEvent.change(ta, { target: { value: '{invalid' } });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument();
    fireEvent.change(ta, { target: { value: '{invalid more' } });
    expect(screen.queryByText(/Invalid JSON/)).not.toBeInTheDocument();
  });
});
