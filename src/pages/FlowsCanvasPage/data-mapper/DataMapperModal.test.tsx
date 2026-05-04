import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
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

describe('DataMapperModal', () => {
  it('renders source + target panes when open', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />);
    expect(screen.getByText('Data Mapper')).toBeInTheDocument();
    // Both panes have a "Schema" tab trigger
    expect(screen.getAllByText('Schema').length).toBeGreaterThanOrEqual(2);
  });

  it('Save button is disabled when nothing changed', () => {
    render(<DataMapperModal open initial={initial} onOpenChange={() => {}} onSave={() => {}} />);
    expect(screen.getByTestId('modal-save')).toBeDisabled();
  });

  it('emits the new config on Save after a target schema edit', () => {
    const onSave = vi.fn();
    const onOpenChange = vi.fn();
    render(<DataMapperModal open initial={initial} onOpenChange={onOpenChange} onSave={onSave} />);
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
    render(<DataMapperModal open initial={initialWithMappings} onOpenChange={() => {}} onSave={() => {}} />);
    fireEvent.click(screen.getAllByTestId('pillchain-empty')[0]!);
    expect(screen.getByText('Built-in')).toBeInTheDocument();
  });
});
