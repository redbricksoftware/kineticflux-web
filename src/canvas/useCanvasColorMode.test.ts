import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useThemeStore } from '@/stores/themeStore';
import { useCanvasColorMode } from './useCanvasColorMode';

const initial = useThemeStore.getState().pref;
afterEach(() => useThemeStore.setState({ pref: initial }));

describe('useCanvasColorMode', () => {
  it.each(['light', 'dark'] as const)('forces %s when the user picked it', (pref) => {
    useThemeStore.setState({ pref });
    expect(renderHook(() => useCanvasColorMode()).result.current).toBe(pref);
  });

  it('leaves the canvas on the system theme for the system preference', () => {
    useThemeStore.setState({ pref: 'system' });
    expect(renderHook(() => useCanvasColorMode()).result.current).toBeUndefined();
  });
});
