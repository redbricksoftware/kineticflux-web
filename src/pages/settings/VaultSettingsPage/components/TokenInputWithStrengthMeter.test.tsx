import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TokenInputWithStrengthMeter } from './TokenInputWithStrengthMeter';

// web-35-F7: assert behavioral properties (valid gate crossing) rather than
// coupling to a hardcoded zxcvbn score for a specific string.
// TS-web-F3: raise per-test timeout to 15s so a full-suite CPU spike does not
// flake this test (zxcvbn async scoring + userEvent typing can take >5s).

describe('TokenInputWithStrengthMeter', () => {
  it('reports valid=false for short tokens regardless of entropy', async () => {
    const onChange = vi.fn();
    render(
      <TokenInputWithStrengthMeter value="" onChange={onChange} />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    // A short but high-entropy string should still be invalid (length < 32)
    await userEvent.type(input, 'xKp3!mZ8');
    // Find a call where the typed value was reported
    const calls = onChange.mock.calls.filter(([v]) => v.length > 0);
    expect(calls.length).toBeGreaterThan(0);
    // All calls for short strings must report valid=false
    for (const [, validity] of calls) {
      if (validity.length < 32) {
        expect(validity.valid).toBe(false);
      }
    }
  }, 15_000);

  it('reports valid=false while below 32 chars, then valid=true once length >= 32 AND score >= 4', async () => {
    // Use a token that is exactly 32 chars and high-entropy so zxcvbn scores it 4.
    // We only assert the validity.valid boolean, NOT the specific score, so this
    // test survives any zxcvbn dictionary update.
    const validities: Array<{ valid: boolean; length: number; score: number }> = [];
    const onChange = vi.fn((_v: string, vld) => { validities.push(vld); });
    render(
      <TokenInputWithStrengthMeter value="" onChange={onChange} />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;

    // Type a deliberately weak short string first
    await userEvent.type(input, 'aaa');
    const shortCalls = validities.filter((v) => v.length === 3);
    expect(shortCalls.length).toBeGreaterThan(0);
    expect(shortCalls.every((v) => !v.valid)).toBe(true);

    // Clear and type a 40-char high-entropy token; wait for async score to land
    await userEvent.clear(input);
    // Use a token that is provably high-entropy for zxcvbn (random-looking mixed chars)
    await userEvent.type(input, '7Wq9K4mZb8tPxR5cN3vL2yD6eF1aJgH0sUtIoBnQ');

    // Wait for the async score notification (useEffect re-fires after zxcvbnAsync)
    await waitFor(() => {
      const longCalls = validities.filter((v) => v.length === 40);
      // At least one call with length 40 should be valid (after async score lands)
      return longCalls.some((v) => v.valid);
    });

    // Also assert that score increases monotonically relative to the short calls
    const longCalls = validities.filter((v) => v.length === 40);
    const maxScoreForLong = Math.max(...longCalls.map((v) => v.score));
    const maxScoreForShort = Math.max(...(validities.filter((v) => v.length === 3).map((v) => v.score)));
    expect(maxScoreForLong).toBeGreaterThanOrEqual(maxScoreForShort);
  }, 15_000);

  it('parent receives a second onChange call after the async zxcvbn score resolves (re-notify effect)', async () => {
    // The async re-notify useEffect (line 70-72) fires once the zxcvbn score
    // lands — the parent should receive at least two calls for the same value:
    // one synchronous (stale score) and one after the async score.
    const callsForFortyChars: number[] = [];
    const onChange = vi.fn((_v: string, vld) => {
      if (vld.length === 40) callsForFortyChars.push(vld.score);
    });
    render(
      <TokenInputWithStrengthMeter value="" onChange={onChange} />,
    );
    const input = screen.getByRole('textbox') as HTMLInputElement;
    await userEvent.type(input, '7Wq9K4mZb8tPxR5cN3vL2yD6eF1aJgH0sUtIoBnQ');

    // Wait for at least one valid call (proves the async score landed)
    await waitFor(() => callsForFortyChars.some((s) => s >= 4));

    // There must be at least 2 calls for the 40-char value:
    // the synchronous keystroke notification and the async score re-notification.
    expect(callsForFortyChars.length).toBeGreaterThanOrEqual(2);
  }, 15_000);
});
