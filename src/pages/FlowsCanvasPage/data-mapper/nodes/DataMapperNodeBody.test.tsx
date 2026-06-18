import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DataMapperNodeBody } from './DataMapperNodeBody';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';

const cfg: DataMapperConfigDTO = {
  mode: 'manual',
  source: { kind: 'sample', data: {}, inferred: { kind: 'object', optional: false, fields: { a: { kind: 'scalar', scalarType: 'string', optional: false } } } },
  target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: { A: { kind: 'scalar', scalarType: 'string', optional: false }, B: { kind: 'scalar', scalarType: 'string', optional: true } } } },
  mappings: [
    { id: 'm1', scope: '$', sourcePath: '$.a', targetPath: '$.A', transforms: [{ kind: 'builtin', op: BuiltinOpENUM.TRIM }] },
  ],
  dynamicFields: [],
  outputMode: 'single', errorMode: 'fail', cacheMode: 'always',
};

describe('DataMapperNodeBody', () => {
  it('renders stats and source/target counts', () => {
    render(<DataMapperNodeBody config={cfg} onOpen={() => {}} />);
    // 1 mapping, 1 with transforms, 0 dynamic
    const stats = screen.getAllByText(/^[0-9]+$/);
    expect(stats[0]?.textContent).toBe('1');
    expect(stats[1]?.textContent).toBe('1');
    expect(stats[2]?.textContent).toBe('0');
    expect(screen.getByText('1 src → 2 tgt')).toBeInTheDocument();
  });

  it('does not crash when a mapping is missing transforms (malformed/legacy config)', () => {
    // FieldMappingDTO.transforms is contractually required, but a persisted or
    // legacy config can carry a mapping without it. The node must render
    // (treating it as zero transforms) instead of throwing and taking down the
    // whole canvas via the error boundary.
    const malformed = {
      ...cfg,
      mappings: [{ id: 'm1', scope: '$', sourcePath: '$.a', targetPath: '$.A' }],
    } as unknown as DataMapperConfigDTO;
    render(<DataMapperNodeBody config={malformed} onOpen={() => {}} />);
    const stats = screen.getAllByText(/^[0-9]+$/);
    expect(stats[0]?.textContent).toBe('1'); // 1 mapping
    expect(stats[1]?.textContent).toBe('0'); // 0 with transforms
  });
});
