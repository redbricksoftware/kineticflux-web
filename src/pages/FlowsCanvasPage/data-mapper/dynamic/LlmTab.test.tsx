import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { describe, it, expect, vi } from 'vitest';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { LlmTab } from './LlmTab';

const config: LlmFieldConfigDTO = {
  prompt: 'Summarize',
  bindings: [],
  model: 'claude-sonnet-5-6',
  temperature: 0.2,
};

const source: SchemaTreeDTO = { kind: 'object', optional: false, fields: { description: { kind: 'scalar', scalarType: 'string', optional: false } } };

describe('LlmTab', () => {
  // WEB-XUX-006: the three field labels were unassociated siblings of their
  // controls (no htmlFor/id).
  it('WEB-XUX-006: prompt and temperature each have a programmatically associated label', () => {
    render(<LlmTab config={config} sourceSchema={source} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Prompt')).toBeInTheDocument();
    expect(screen.getByLabelText('Temperature')).toBeInTheDocument();
  });

  it('clearing the temperature leaves it unset', () => {
    const onChange = vi.fn();
    render(<LlmTab config={config} sourceSchema={source} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Temperature'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty('temperature');
  });

  it('takes a temperature as it is typed, key by key', async () => {
    const seen = vi.fn();
    function Tab() {
      const [value, setValue] = useState(config);
      return <LlmTab config={value} sourceSchema={source} onChange={(next) => { seen(next.temperature); setValue(next); }} />;
    }
    const { container } = render(<Tab />);
    const field = screen.getByLabelText('Temperature');
    await userEvent.clear(field);
    await userEvent.type(field, '.5');
    expect(field).toHaveValue('.5');
    expect(seen).toHaveBeenLastCalledWith(0.5);
    await userEvent.type(field, 'e');
    expect(field).toHaveValue('.5e');
    expect(canBeSaved([container])).toBe(false);
  });

  it('says whose model it uses instead of offering one, and stores none (web-039-03, runner-191-02)', () => {
    const onChange = vi.fn();
    render(<LlmTab config={config} sourceSchema={source} onChange={onChange} />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText(/connected Language Model step/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'x' } });
    expect(onChange).toHaveBeenCalledWith({ ...config, prompt: 'x', model: '' });
  });

  it('sends the fields that the prompt names (web-039-07)', () => {
    const onChange = vi.fn();
    render(<LlmTab config={config} sourceSchema={source} onChange={onChange} />);
    const prompt = screen.getByLabelText('Prompt');
    fireEvent.change(prompt, { target: { value: '{{$.a}} {{ $.b.c }} {{$dynamic.d}} {{$.a}} {{note}} {{$.no good}}' } });
    expect(onChange.mock.lastCall![0]).toMatchObject({ bindings: ['$.a', '$.b.c', '$dynamic.d'] });
  });

  it('offers no field that a run cannot read, and says which (web-908-03)', () => {
    const text = { kind: 'scalar', scalarType: 'string', optional: false } as const;
    const fields: SchemaTreeDTO = { kind: 'object', optional: false, fields: { a: text, 'first-name': text, 'a{b}': text, address: { kind: 'object', optional: false, fields: { 'zip code': text, city: text } } } };
    const { rerender } = render(<LlmTab config={config} sourceSchema={fields} onChange={vi.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['a', "['first-name']", "address['zip code']", 'address.city']);
    expect(screen.getByText(/cannot be used here.*: a\{b\}$/i)).toBeInTheDocument();
    rerender(<LlmTab config={config} sourceSchema={source} onChange={vi.fn()} />);
    expect(screen.queryByText(/cannot be used here/i)).not.toBeInTheDocument();
  });

  it('writes a placeholder as the run looks for it, and offers the fields of the source (web-039-07)', () => {
    const onChange = vi.fn();
    render(<LlmTab config={{ ...config, prompt: 'Sum {{ $.a }}', bindings: ['$.a'] }} sourceSchema={source} onChange={onChange} />);
    fireEvent.blur(screen.getByLabelText('Prompt'));
    expect(onChange.mock.lastCall![0]).toMatchObject({ prompt: 'Sum {{$.a}}', bindings: ['$.a'] });
    fireEvent.click(screen.getByRole('button', { name: 'description' }));
    expect(onChange.mock.lastCall![0]).toMatchObject({ prompt: 'Sum {{ $.a }}{{$.description}}', bindings: ['$.a', '$.description'] });
  });
});
