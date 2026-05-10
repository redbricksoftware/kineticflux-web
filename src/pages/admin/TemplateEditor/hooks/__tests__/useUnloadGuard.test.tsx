import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useUnloadGuard } from '../useUnloadGuard';

// useBlocker requires a data router context — mock it out so we can test the
// beforeunload wiring in isolation. The blocker's confirm behaviour is tested
// indirectly via the real useUnsavedChangesGuard test suite.
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useBlocker: vi.fn(() => ({ state: 'unblocked' })),
  };
});

describe('useUnloadGuard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches a beforeunload listener when dirty=true', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = renderHook(() => useUnloadGuard(true));
    expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));

    unmount();
    expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));
  });

  it('does not attach listener when dirty=false', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderHook(() => useUnloadGuard(false));
    const beforeunloadCalls = addSpy.mock.calls.filter((c) => c[0] === 'beforeunload');
    expect(beforeunloadCalls).toHaveLength(0);
  });
});
