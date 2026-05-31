import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import i18n from 'i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useUnloadGuard } from '../useUnloadGuard';
import type * as ReactRouter from 'react-router';

// useBlocker requires a data router context — mock it out so we can test the
// beforeunload wiring and the blocked-confirm prompt in isolation.
const proceed = vi.fn();
const reset = vi.fn();
let blockerState: 'unblocked' | 'blocked' = 'unblocked';
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useBlocker: vi.fn(() => ({ state: blockerState, proceed, reset })),
  };
});

describe('useUnloadGuard', () => {
  beforeEach(() => {
    setupI18nForTests();
    blockerState = 'unblocked';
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

  it('prompts with the translated unsaved-changes message when navigation is blocked', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    blockerState = 'blocked';

    renderHook(() => useUnloadGuard(true));

    const expected = i18n.t('common:unsavedChanges.confirm');
    // Must be the localized string, and the key must resolve to real copy.
    expect(expected).not.toBe('common:unsavedChanges.confirm');
    expect(confirmSpy).toHaveBeenCalledWith(expected);
    expect(proceed).toHaveBeenCalledOnce();
  });
});
