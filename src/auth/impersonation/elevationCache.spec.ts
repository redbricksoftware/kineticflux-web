import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setCachedElevationReason, getCachedElevationReason, clearCachedElevationReason, subscribeElevationCache } from './elevationCache';

describe('elevationCache', () => {
  beforeEach(() => { vi.useFakeTimers(); clearCachedElevationReason(); });
  afterEach(() => { vi.useRealTimers(); });

  it('returns null when nothing cached', () => {
    expect(getCachedElevationReason()).toBeNull();
  });

  it('returns the reason within the TTL', () => {
    setCachedElevationReason('reason text', 30_000);
    vi.advanceTimersByTime(15_000);
    expect(getCachedElevationReason()).toEqual({ reason: 'reason text', expiresAt: expect.any(Number) });
  });

  it('returns null after TTL expires', () => {
    setCachedElevationReason('reason text', 30_000);
    vi.advanceTimersByTime(31_000);
    expect(getCachedElevationReason()).toBeNull();
  });

  it('clear removes the cache', () => {
    setCachedElevationReason('r', 30_000);
    clearCachedElevationReason();
    expect(getCachedElevationReason()).toBeNull();
  });

  it('subscribers are notified on set + clear', () => {
    const cb = vi.fn();
    const unsub = subscribeElevationCache(cb);
    setCachedElevationReason('r', 30_000);
    clearCachedElevationReason();
    expect(cb).toHaveBeenCalledTimes(2);
    unsub();
  });
});
