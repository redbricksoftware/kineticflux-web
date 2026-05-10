import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useTemplateDirtyState } from '../useTemplateDirtyState';

const initial = {
  name: 'A',
  description: null,
  icon: null,
  gradient: null,
  categoryIds: [] as string[],
  nodes: [] as unknown[],
  edges: [] as unknown[],
};

describe('useTemplateDirtyState', () => {
  it('returns false when current matches loaded', () => {
    const { result } = renderHook(() => useTemplateDirtyState(initial, initial));
    expect(result.current).toBe(false);
  });

  it('returns true when name diverges', () => {
    const { result } = renderHook(() => useTemplateDirtyState(initial, { ...initial, name: 'B' }));
    expect(result.current).toBe(true);
  });

  it('returns true when nodes diverge', () => {
    const { result } = renderHook(() =>
      useTemplateDirtyState(initial, { ...initial, nodes: [{ id: 'x' }] }),
    );
    expect(result.current).toBe(true);
  });
});
