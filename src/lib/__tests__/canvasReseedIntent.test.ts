import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  markReseedIntent,
  consumeReseedIntent,
  clearReseedIntent,
  resetReseedIntents,
} from '../canvasReseedIntent';

const FLOW = 'flow-1';
const OTHER_FLOW = 'flow-2';

describe('canvasReseedIntent', () => {
  beforeEach(() => resetReseedIntents());
  afterEach(() => vi.useRealTimers());

  it('hands back the reason for the version it was declared against', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    expect(consumeReseedIntent(FLOW, 'v2')).toBe('revert');
  });

  it('consumes once — a second version change is not covered by the first declaration', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    consumeReseedIntent(FLOW, 'v2');
    expect(consumeReseedIntent(FLOW, 'v2')).toBeNull();
  });

  it('does NOT authorize a different version than the one declared', () => {
    // The whole point of naming the version: a revert to v2 must never bless
    // another editor's v9 landing first.
    markReseedIntent(FLOW, 'v2', 'revert');
    expect(consumeReseedIntent(FLOW, 'v9')).toBeNull();
  });

  it('leaves a non-matching declaration in place — its reload may still be in flight', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    consumeReseedIntent(FLOW, 'v9');
    expect(consumeReseedIntent(FLOW, 'v2')).toBe('revert');
  });

  it('scopes declarations per flow', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    expect(consumeReseedIntent(OTHER_FLOW, 'v2')).toBeNull();
    expect(consumeReseedIntent(FLOW, 'v2')).toBe('revert');
  });

  it('returns null for a null version id rather than matching anything', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    expect(consumeReseedIntent(FLOW, null)).toBeNull();
  });

  it('expires — a reload that never arrived cannot authorize a clobber later', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-06T00:00:00.000Z'));
    markReseedIntent(FLOW, 'v2', 'revert');
    vi.setSystemTime(new Date('2026-08-06T00:01:01.000Z'));
    expect(consumeReseedIntent(FLOW, 'v2')).toBeNull();
  });

  it('survives up to the TTL', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-06T00:00:00.000Z'));
    markReseedIntent(FLOW, 'v2', 'discardMine');
    vi.setSystemTime(new Date('2026-08-06T00:00:59.000Z'));
    expect(consumeReseedIntent(FLOW, 'v2')).toBe('discardMine');
  });

  it('can be withdrawn when the reload it described failed', () => {
    markReseedIntent(FLOW, 'v2', 'revert');
    clearReseedIntent(FLOW);
    expect(consumeReseedIntent(FLOW, 'v2')).toBeNull();
  });
});
