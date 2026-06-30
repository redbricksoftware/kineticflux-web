import { useLayoutEffect } from 'react';

/**
 * Resize a <textarea> to fit its content, capped at `maxPx`, then scroll.
 * Re-runs whenever `value` changes (the controlled value drives content height).
 *
 * jsdom never lays out, so `scrollHeight` is 0 under test; the `next > 0` guard
 * leaves the height at `auto` rather than collapsing the box to 0px.
 */
export function useAutosizeTextarea(
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string,
  maxPx = 112, // ~4 lines at the Catalyst 24px line-height + vertical padding
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight, maxPx);
    if (next > 0) el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxPx ? 'auto' : 'hidden';
  }, [ref, value, maxPx]);
}
