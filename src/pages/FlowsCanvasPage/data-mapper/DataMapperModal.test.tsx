import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { DataMapperModal } from './DataMapperModal';

const initial: DataMapperConfigDTO = {
  mode: 'manual',
  source: {
    kind: 'sample',
    data: { firstName: 'John' },
    inferred: {
      kind: 'object',
      optional: false,
      fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    },
  },
  target: {
    kind: 'manual',
    inferred: {
      kind: 'object',
      optional: false,
      fields: { FirstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    },
  },
  mappings: [],
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
};

const initialWithMappings: DataMapperConfigDTO = {
  ...initial,
  mappings: [
    {
      id: 'm1',
      scope: '$',
      sourcePath: '$.firstName',
      targetPath: '$.FirstName',
      transforms: [],
    },
  ],
};

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('DataMapperModal', () => {
  it('renders source + target panes when open', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    expect(screen.getByText('Data Mapper')).toBeInTheDocument();
    // Both panes have a "Schema" tab trigger
    expect(screen.getAllByText('Schema').length).toBeGreaterThanOrEqual(2);
  });

  it('Save button is disabled when nothing changed', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    expect(screen.getByTestId('modal-save')).toBeDisabled();
  });

  it('emits the new config on Save after a target schema edit', () => {
    const onSave = vi.fn();
    const onOpenChange = vi.fn();
    render(<DataMapperModal open initial={initial} onOpenChange={onOpenChange} onSave={onSave} />, { wrapper });
    // Add a target field to make the modal dirty
    fireEvent.click(screen.getByText(/Add field/));
    expect(screen.getByTestId('modal-save')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('modal-save'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        target: expect.objectContaining({
          inferred: expect.objectContaining({
            fields: expect.objectContaining({
              FirstName: expect.anything(),
              newField: expect.anything(),
            }),
          }),
        }),
      }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('opens TransformEditor when a line is clicked', async () => {
    render(<DataMapperModal open initial={initialWithMappings} onOpenChange={() => {}} onSave={() => {}} />, { wrapper });
    fireEvent.click(screen.getAllByTestId('pillchain-empty')[0]!);
    expect(screen.getByText('Built-in')).toBeInTheDocument();
  });

  it('renders the reset-to-upstream button when wiredUpstream is provided and source is not upstream', () => {
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={() => {}}
        wiredUpstream={{ vertexId: 'agent-1', outputName: 'response' }}
      />,
      { wrapper },
    );
    expect(screen.getByTestId('source-reset-to-upstream')).toBeInTheDocument();
  });

  it('does not render reset-to-upstream when no wiredUpstream is provided', () => {
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={() => {}}
      />,
      { wrapper },
    );
    expect(screen.queryByTestId('source-reset-to-upstream')).not.toBeInTheDocument();
  });

  it('discard button opens DangerConfirmDialog instead of window.confirm', () => {
    // R3 finding #14: window.confirm must not be called; DangerConfirmDialog renders instead
    const confirmSpy = vi.spyOn(window, 'confirm');
    const onOpenChange = vi.fn();
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={onOpenChange}
        onSave={() => {}}
      />,
      { wrapper },
    );
    // Make the modal dirty first
    fireEvent.click(screen.getByText(/Add field/));
    // Cancel button triggers the discard flow
    fireEvent.click(screen.getAllByText('Cancel')[0]!);
    // window.confirm must NOT be called
    expect(confirmSpy).not.toHaveBeenCalled();
    // The modal should NOT have closed (dialog is waiting for confirmation)
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    confirmSpy.mockRestore();
  });

  it('flips source to upstream when reset-to-upstream is clicked', () => {
    const onSave = vi.fn();
    render(
      <DataMapperModal
        open
        initial={initial}
        onOpenChange={() => {}}
        onSave={onSave}
        wiredUpstream={{ vertexId: 'agent-1', outputName: 'response' }}
      />,
      { wrapper },
    );
    fireEvent.click(screen.getByTestId('source-reset-to-upstream'));
    // After click, the modal becomes dirty so Save activates; clicking Save
    // emits the new config with source.kind === 'upstream'.
    fireEvent.click(screen.getByTestId('modal-save'));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          kind: 'upstream',
          vertexId: 'agent-1',
          outputName: 'response',
        }),
      }),
    );
  });
});
