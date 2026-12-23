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
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'x' } });
    expect(onChange).toHaveBeenCalledWith({ ...ai, prompt: 'x', model: '' });
  });

  it('the checkbox has its text as its name, and a click on the text sets it (web-911-05)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: 'Sum {{$.a}}' }} onChange={onChange} />);
    expect(screen.getByRole('checkbox')).toHaveAccessibleName(/payload/i);
    fireEvent.click(screen.getByText(/payload/i, { selector: 'label' }));
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall![0]).toMatchObject({ bindings: ['$.a'] });
  });

  it('without the whole payload it sends the fields that the prompt names (as web-039-07)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: 'Sum {{$.a}}' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange.mock.lastCall![0]).toMatchObject({ bindings: ['$.a'] });
  });

  it('a field whose name only begins like the dynamic ones is sent (web-911-07)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: '{{$.$dynamically}} {{$dynamic.a}} {{$.$dynamic.b}}' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onChange.mock.lastCall![0]).toMatchObject({ bindings: ['$.$dynamically'] });
  });

  it('and those that it names after an edit (web-908-06)', () => {
    const onChange = vi.fn();
    render(<AiModeCenterPane ai={{ ...ai, prompt: 'Sum {{$.a}}', bindings: ['$.a'] }} onChange={onChange} />);
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Sum {{$.b}}' } });
    expect(onChange.mock.lastCall![0]).toMatchObject({ prompt: 'Sum {{$.b}}', bindings: ['$.b'] });
  });

  // Shown by the runner's runAiMapping: a listed `$dynamic.x` fails the run, `$.$dynamic.x` becomes
  // "undefined", and what is not listed reaches the model as it is written (web-909-01).
  it('neither sends nor hides a placeholder that a run does not fill in', () => {
    const onChange = vi.fn();
    const prompt = 'Sum {{$.a}}, {{$dynamic.x}}, {{$.$dynamic.x}} and {{$.first-name}}';
    const { rerender } = render(<AiModeCenterPane ai={{ ...ai, bindings: [], prompt: '' }} onChange={onChange} />);
    expect(screen.queryByText(/does not fill in/)).not.toBeInTheDocument();
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: prompt } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ prompt, bindings: ['$.a'] }));

    rerender(<AiModeCenterPane ai={{ ...ai, bindings: ['$.a'], prompt }} onChange={onChange} />);
    expect(screen.getByText(/does not fill in/)).toHaveTextContent('$dynamic.x, $.$dynamic.x, $.first-name');
    rerender(<AiModeCenterPane ai={{ ...ai, prompt }} onChange={onChange} />); // the whole payload: no placeholder is filled in
    expect(screen.getByText(/does not fill in/)).toHaveTextContent('$.a, $dynamic.x');
  });
});
