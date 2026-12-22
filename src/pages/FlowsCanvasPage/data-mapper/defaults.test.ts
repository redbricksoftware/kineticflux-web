import { describe, it, expect } from 'vitest';
import { DEFAULT_AI_CONFIG } from './defaults';

describe('DEFAULT_AI_CONFIG', () => {
  // Current Claude and GPT models do not accept a temperature, and the runner
  // logs a warning for every one that is set.
  it('names a current model and sets no temperature', () => {
    expect(DEFAULT_AI_CONFIG.model).toBe('claude-sonnet-5-6');
    expect(DEFAULT_AI_CONFIG).not.toHaveProperty('temperature');
  });
});
