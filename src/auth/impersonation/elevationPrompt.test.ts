import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  promptElevationReason,
  registerElevationPromptListener,
  __resetElevationPromptForTests,
} from './elevationPrompt';

beforeEach(() => {
  __resetElevationPromptForTests();
});

describe('promptElevationReason', () => {
  it('coalesces concurrent callers onto one modal and resolves them all with the same reason', async () => {
    const onPrompt = vi.fn();
    let resolveReq: ((r: string | null) => void) | null = null;
    registerElevationPromptListener((req) => {
      if (req) {
        onPrompt(req.actionDescription);
        resolveReq = req.resolve;
      }
    });

    // Two near-simultaneous writes both need an elevation reason.
    const p1 = promptElevationReason('PATCH /a');
    const p2 = promptElevationReason('PATCH /b');

    // Only ONE modal should have opened.
    expect(onPrompt).toHaveBeenCalledTimes(1);

    // The single resolution feeds both callers.
    resolveReq!('investigating incident 42');
    await expect(p1).resolves.toBe('investigating incident 42');
    await expect(p2).resolves.toBe('investigating incident 42');
  });

  it('does not silently cancel an earlier request when a newer prompt arrives — both resolve their own value', async () => {
    const resolvers: Array<(r: string | null) => void> = [];
    registerElevationPromptListener((req) => {
      if (req) resolvers.push(req.resolve);
    });

    const p1 = promptElevationReason('PATCH /first');
    // Resolve the first prompt (user confirms).
    resolvers[0]!('reason one');
    await expect(p1).resolves.toBe('reason one');

    // A later, distinct prompt (after the first resolved + cleared) opens fresh.
    const p2 = promptElevationReason('PATCH /second');
    expect(resolvers.length).toBe(2);
    resolvers[1]!('reason two');
    await expect(p2).resolves.toBe('reason two');
  });

  it('never resolves an in-flight caller with null just because another caller appeared', async () => {
    const resolvers: Array<(r: string | null) => void> = [];
    registerElevationPromptListener((req) => {
      if (req) resolvers.push(req.resolve);
    });

    const p1 = promptElevationReason('PATCH /x');
    const p2 = promptElevationReason('PATCH /y');
    // Exactly one prompt is open; neither caller was force-resolved with null.
    expect(resolvers.length).toBe(1);

    let p1Settled = false;
    void p1.then(() => { p1Settled = true; });
    await Promise.resolve();
    expect(p1Settled).toBe(false);

    resolvers[0]!('shared reason');
    await expect(p1).resolves.toBe('shared reason');
    await expect(p2).resolves.toBe('shared reason');
  });
});
