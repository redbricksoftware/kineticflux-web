import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { LlmTab } from './LlmTab';

const config: LlmFieldConfigDTO = {
  prompt: 'Summarize',
  bindings: [],
  model: 'claude-sonnet-5-6',
  temperature: 0.2,
};

describe('LlmTab', () => {
  // WEB-XUX-006: the three field labels were unassociated siblings of their
  // controls (no htmlFor/id).
  it('WEB-XUX-006: prompt, model, and temperature each have a programmatically associated label', () => {
    render(<LlmTab config={config} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Prompt')).toBeInTheDocument();
    expect(screen.getByLabelText('Model')).toBeInTheDocument();
    expect(screen.getByLabelText('Temperature')).toBeInTheDocument();
  });

  it('offers only the current Claude and GPT models', () => {
    render(<LlmTab config={config} onChange={vi.fn()} />);
    const options = within(screen.getByLabelText('Model')).getAllByRole<HTMLOptionElement>('option');
    expect(options.map((o) => o.value)).toEqual([
      'claude-fable-5-2',
      'claude-opus-5-6',
      'claude-sonnet-5-6',
      'claude-haiku-5-5',
      'gpt-6.3-astra',
      'gpt-6.2-sol',
      'gpt-6.1-terra',
      'gpt-6-luna',
    ]);
  });

  it('shows a saved model outside the list instead of another one', () => {
    render(<LlmTab config={{ ...config, model: 'gemini-3.8-flash' }} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Model')).toHaveValue('gemini-3.8-flash');
  });

  it('clearing the temperature leaves it unset', () => {
    const onChange = vi.fn();
    render(<LlmTab config={config} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Temperature'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty('temperature');
  });
});
