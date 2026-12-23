import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { DataMapperAdvancedSettings } from './DataMapperAdvancedSettings';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';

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
  it('renders the settings, and none for the cache, which never did anything (runner-008-13)', () => {
    render(<DataMapperAdvancedSettings value={cfg} onChange={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Output mode')).toBeInTheDocument();
    expect(screen.getByText('On error')).toBeInTheDocument();
    expect(screen.queryByText('Cache mode')).toBeNull();
    // Fallback payload only shows when errorMode === 'fallback'
    expect(screen.queryByText('Fallback payload')).toBeNull();
  });

  it('shows fallback payload when errorMode is fallback', () => {
    render(<DataMapperAdvancedSettings value={{ ...cfg, errorMode: 'fallback' }} onChange={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Fallback payload')).toBeInTheDocument();
  });

  it('takes a fallback that is typed character by character', () => {
    const onChange = vi.fn();
    render(<DataMapperAdvancedSettings value={{ ...cfg, errorMode: 'fallback' }} onChange={onChange} onClose={vi.fn()} />);
    for (const text of ['{', '{"', '{"a', '{"a"', '{"a":', '{"a":1', '{"a":1}']) {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
      expect(screen.getByRole('textbox')).toHaveValue(text);
    }
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ fallbackPayload: { a: 1 } }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('emits a new config when Output mode changes', () => {
    const onChange = vi.fn();
    render(<DataMapperAdvancedSettings value={{ ...cfg, cacheMode: 'byHash' }} onChange={onChange} onClose={vi.fn()} />);
    const select = screen.getAllByRole('combobox')[0]!;
    fireEvent.change(select, { target: { value: 'wrapInArray' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ outputMode: 'wrapInArray', cacheMode: 'byHash' }));
  });

  // WEB-XUX-006: Setting rendered a bare <label> sibling of its (opaque)
  // control — no programmatic association. Now a role="group" wrapper with
  // aria-labelledby, mirroring InputRow.tsx's established pattern.
  it('WEB-XUX-006: each Setting exposes a programmatically-labeled group', () => {
    render(<DataMapperAdvancedSettings value={cfg} onChange={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Output mode' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'On error' })).toBeInTheDocument();
  });
});
