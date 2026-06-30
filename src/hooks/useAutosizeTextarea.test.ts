import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAutosizeTextarea } from './useAutosizeTextarea';

// jsdom does not lay out elements, so scrollHeight is always 0. Stub a fixed
// scrollHeight on a real <textarea> to exercise the sizing math.
function makeTextarea(scrollHeight: number): HTMLTextAreaElement {
  const el = document.createElement('textarea');
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  return el;
}

describe('useAutosizeTextarea', () => {
  it('grows to the content height and hides overflow when below the cap', () => {
    const el = makeTextarea(60);
    renderHook(() => useAutosizeTextarea({ current: el }, 'a', 112));
    expect(el.style.height).toBe('60px');
    expect(el.style.overflowY).toBe('hidden');
  });

  it('caps the height and enables scroll when content exceeds the cap', () => {
    const el = makeTextarea(300);
    renderHook(() => useAutosizeTextarea({ current: el }, 'lots of text', 112));
    expect(el.style.height).toBe('112px');
    expect(el.style.overflowY).toBe('auto');
  });

  it('does not set a numeric height when scrollHeight is 0 (unmeasured/jsdom)', () => {
    const el = makeTextarea(0);
    renderHook(() => useAutosizeTextarea({ current: el }, '', 112));
    expect(el.style.height).toBe('auto');
  });

  it('is a no-op when the ref is null', () => {
    expect(() => renderHook(() => useAutosizeTextarea({ current: null }, 'x', 112))).not.toThrow();
  });
});
