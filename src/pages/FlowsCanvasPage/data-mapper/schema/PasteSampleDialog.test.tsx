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
});
