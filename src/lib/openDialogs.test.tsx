import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hasOpenDialog, useHasOpenDialog, useRegisterOpenDialog } from './openDialogs';

describe('openDialogs registry', () => {
  it('tracks open/close transitions and nested dialogs', () => {
    const observer = renderHook(() => useHasOpenDialog());
    expect(observer.result.current).toBe(false);
    expect(hasOpenDialog()).toBe(false);

    const first = renderHook(({ open }: { open: boolean }) => useRegisterOpenDialog(open), {
      initialProps: { open: false },
    });
    expect(observer.result.current).toBe(false);

    first.rerender({ open: true });
    expect(observer.result.current).toBe(true);
    expect(hasOpenDialog()).toBe(true);

    const second = renderHook(({ open }: { open: boolean }) => useRegisterOpenDialog(open), {
      initialProps: { open: true },
    });
    expect(observer.result.current).toBe(true);

    first.rerender({ open: false });
    expect(observer.result.current).toBe(true);

    second.unmount();
    expect(observer.result.current).toBe(false);
    expect(hasOpenDialog()).toBe(false);

    observer.unmount();
  });

  it('cleans up registration when an open dialog unmounts directly', () => {
    const observer = renderHook(() => useHasOpenDialog());
    const dialog = renderHook(() => useRegisterOpenDialog(true));
    expect(observer.result.current).toBe(true);

    dialog.unmount();
    expect(observer.result.current).toBe(false);
    observer.unmount();
  });
});
