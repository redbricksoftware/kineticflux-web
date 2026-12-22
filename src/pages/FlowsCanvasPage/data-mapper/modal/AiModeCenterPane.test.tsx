import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
import { AiModeCenterPane } from './AiModeCenterPane';

const ai: AiConfigDTO = {
  prompt: 'Summarize',
  bindings: 'wholePayload',
  model: 'claude-sonnet-5-6',
  temperature: 0.2,
};

describe('AiModeCenterPane', () => {
  // WEB-XUX-006: the model + temperature labels were unassociated siblings
  // of their controls (no htmlFor/id).
  it('WEB-XUX-006: temperature has a programmatically associated label', () => {
    render(<AiModeCenterPane ai={ai} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Temperature')).toBeInTheDocument();
  });

  it('clearing the temperature leaves it unset', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={ai} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Temperature'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty('temperature');
  });

  it('says whose model it uses instead of offering one, and stores none (web-039-03, runner-191-02)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={ai} onChange={onChange} />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText(/connected Language Model step/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x' } });
    expect(onChange).toHaveBeenCalledWith({ ...ai, prompt: 'x', model: '' });
  });

  it('without the whole payload it sends the fields that the prompt names (as web-039-07)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: 'Sum {{$.a}}' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange.mock.lastCall![0]).toMatchObject({ bindings: ['$.a'] });
  });

  it('and those that it names after an edit (web-908-06)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: 'Sum {{$.a}}', bindings: ['$.a'] }} onChange={onChange} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Sum {{$.b}}' } });
    expect(onChange.mock.lastCall![0]).toMatchObject({ prompt: 'Sum {{$.b}}', bindings: ['$.b'] });
  });
});
