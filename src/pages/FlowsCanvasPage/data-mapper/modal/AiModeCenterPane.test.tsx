import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
import { AiModeCenterPane } from './AiModeCenterPane';

const ai: AiConfigDTO = {
  prompt: 'Summarize',
  bindings: 'wholePayload',
  model: 'claude-sonnet-4-6',
  temperature: 0.2,
};

describe('AiModeCenterPane', () => {
  // WEB-XUX-006: the model + temperature labels were unassociated siblings
  // of their controls (no htmlFor/id).
  it('WEB-XUX-006: model and temperature each have a programmatically associated label', () => {
    render(<AiModeCenterPane ai={ai} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Model')).toBeInTheDocument();
    expect(screen.getByLabelText('Temperature')).toBeInTheDocument();
  });
});
