import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { LlmFieldConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import { LlmTab } from './LlmTab';

const config: LlmFieldConfigDTO = {
  prompt: 'Summarize',
  bindings: [],
  model: 'claude-sonnet-4-6',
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
});
