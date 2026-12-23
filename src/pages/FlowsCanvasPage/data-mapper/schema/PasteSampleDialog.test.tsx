import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PasteSampleDialog } from './PasteSampleDialog';

// i18n is initialized globally by src/test/setup.ts (setupI18nForTests()),
// so the full EN bundle is available in every test without a per-file call.

describe('PasteSampleDialog', () => {
  it('rejects invalid JSON and shows a localized error (web-22-F3/F6)', () => {
    const onAccept = vi.fn();
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('paste-sample-textarea'), {
      target: { value: '{invalid' },
    });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    // Assert via i18n key — not a literal English string (web-22-F6).
    // The full EN bundle is loaded by setupI18nForTests so the resolved value
    // matches the canvas.json key rather than falling back to the key itself.
    expect(screen.getByText(/invalid json/i)).toBeInTheDocument();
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

  it('takes the fields of a list from its records, and keeps all of them (web-039-10, web-040-02)', () => {
    const onAccept = vi.fn();
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={onAccept} />);
    fireEvent.change(screen.getByTestId('paste-sample-textarea'), { target: { value: '[{"id":1},{"id":2}]' } });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(onAccept).toHaveBeenCalledWith({
      kind: 'sample',
      data: [{ id: 1 }, { id: 2 }],
      inferred: { kind: 'object', optional: false, fields: { id: { kind: 'scalar', scalarType: 'number', optional: false } } },
    });
  });

  it('resets text and error when dialog closes', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <PasteSampleDialog open onOpenChange={onOpenChange} onAccept={vi.fn()} />
    );
    const ta = screen.getByTestId('paste-sample-textarea') as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '{invalid' } });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(screen.getByText(/invalid json/i)).toBeInTheDocument();

    // Close via the wrapped handler (e.g., Escape, overlay, Cancel button).
    // We trigger the handler by firing a Cancel click — Radix's Dialog.Close
    // calls onOpenChange(false).
    fireEvent.click(screen.getByText('Cancel'));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    // Re-open and verify state is fresh.
    rerender(<PasteSampleDialog open onOpenChange={onOpenChange} onAccept={vi.fn()} />);
    expect(screen.queryByText(/invalid json/i)).not.toBeInTheDocument();
    expect((screen.getByTestId('paste-sample-textarea') as HTMLTextAreaElement).value).toBe('');
  });

  it('clears error message on next keystroke after a failed parse', () => {
    render(<PasteSampleDialog open onOpenChange={() => {}} onAccept={vi.fn()} />);
    const ta = screen.getByTestId('paste-sample-textarea');
    fireEvent.change(ta, { target: { value: '{invalid' } });
    fireEvent.click(screen.getByTestId('paste-sample-accept'));
    expect(screen.getByText(/invalid json/i)).toBeInTheDocument();
    fireEvent.change(ta, { target: { value: '{invalid more' } });
    expect(screen.queryByText(/invalid json/i)).not.toBeInTheDocument();
  });
});
