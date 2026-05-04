import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DataMapperAdvancedSettings } from './DataMapperAdvancedSettings';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';

const cfg: DataMapperConfigDTO = {
  mode: 'manual',
  source: { kind: 'sample', data: {}, inferred: { kind: 'object', optional: false, fields: {} } },
  target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
  mappings: [],
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
};

describe('DataMapperAdvancedSettings', () => {
  it('renders the four settings', () => {
    render(<DataMapperAdvancedSettings value={cfg} onChange={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Output mode')).toBeInTheDocument();
    expect(screen.getByText('On error')).toBeInTheDocument();
    expect(screen.getByText('Cache mode')).toBeInTheDocument();
    // Fallback payload only shows when errorMode === 'fallback'
    expect(screen.queryByText('Fallback payload')).toBeNull();
  });

  it('shows fallback payload when errorMode is fallback', () => {
    render(<DataMapperAdvancedSettings value={{ ...cfg, errorMode: 'fallback' }} onChange={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Fallback payload')).toBeInTheDocument();
  });

  it('emits a new config when Output mode changes', () => {
    const onChange = vi.fn();
    render(<DataMapperAdvancedSettings value={cfg} onChange={onChange} onClose={vi.fn()} />);
    const select = screen.getAllByRole('combobox')[0]!;
    fireEvent.change(select, { target: { value: 'wrapInArray' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ outputMode: 'wrapInArray' }));
  });
});
