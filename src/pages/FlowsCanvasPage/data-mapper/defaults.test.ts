import { describe, it, expect } from 'vitest';
import { DEFAULT_AI_CONFIG } from './defaults';

describe('DEFAULT_AI_CONFIG', () => {
  // The run refuses a model other than that of the connected step.
  // Current Claude and GPT models do not accept a temperature, and the runner
  // logs a warning for every one that is set.
  it('leaves the model to the connected step, and sets no temperature', () => {
    expect(DEFAULT_AI_CONFIG.model).toBe('');
    expect(DEFAULT_AI_CONFIG).not.toHaveProperty('temperature');
  });
});
