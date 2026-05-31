import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import i18n from 'i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';
import type * as ReactRouter from 'react-router';

// useBlocker requires a data router context — mock it so we can drive the
// blocked state and assert the confirm prompt without a real router.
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

describe('useUnsavedChangesGuard', () => {
  beforeEach(() => {
    setupI18nForTests();
    blockerState = 'unblocked';
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches a beforeunload listener when active=true', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');

    const { unmount } = renderHook(() => useUnsavedChangesGuard(true));
    expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));

    unmount();
    expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));
  });

  it('does not attach listener when active=false', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    renderHook(() => useUnsavedChangesGuard(false));
    const beforeunloadCalls = addSpy.mock.calls.filter((c) => c[0] === 'beforeunload');
    expect(beforeunloadCalls).toHaveLength(0);
  });

  it('prompts with the translated unsaved-changes message when navigation is blocked', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    blockerState = 'blocked';

    renderHook(() => useUnsavedChangesGuard(true));

    const expected = i18n.t('common:unsavedChanges.confirm');
    // The prompt must be the localized string (not a naked English literal),
    // and the key must actually resolve to copy (not echo the key path).
    expect(expected).not.toBe('common:unsavedChanges.confirm');
    expect(confirmSpy).toHaveBeenCalledWith(expected);
    expect(proceed).toHaveBeenCalledOnce();
  });
});
