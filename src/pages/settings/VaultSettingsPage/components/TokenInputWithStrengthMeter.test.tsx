import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TokenInputWithStrengthMeter } from './TokenInputWithStrengthMeter';

describe('TokenInputWithStrengthMeter', () => {
  it('reports valid=false for short tokens, valid=true for long+strong tokens', async () => {
    let lastValidity = { valid: true, length: 0, score: 0 };
    const onChange = vi.fn();
    render(
      <TokenInputWithStrengthMeter
        value=""
        onChange={(value, validity) => {
          lastValidity = validity;
          onChange(value);
        }}
      />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    await userEvent.type(input, 'abc');
    expect(lastValidity.valid).toBe(false);
    expect(lastValidity.length).toBe(3);

    // a long, high-entropy token: 40 random base58-ish chars
    await userEvent.clear(input);
    await userEvent.type(input, '7Wq9K4mZb8tPxR5cN3vL2yD6eF1aJgH0sUtIoBnQ');
    expect(lastValidity.length).toBe(40);
    expect(lastValidity.score).toBeGreaterThanOrEqual(4);
    expect(lastValidity.valid).toBe(true);
  });
});
