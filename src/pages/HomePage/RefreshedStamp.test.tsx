import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { RefreshedStamp } from './RefreshedStamp';

setupI18nForTests();

describe('RefreshedStamp', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows 0 seconds when dataUpdatedAt equals now', () => {
    vi.useFakeTimers();
    const now = Date.now();
    render(<RefreshedStamp dataUpdatedAt={now} />);
    // Should read exactly 0 seconds elapsed immediately (pin the number, not
    // just "contains a 0" — the loose /0/ matched any digit-0 string).
    const text = screen.getByText(/\d+/).textContent ?? '';
    const match = /(\d+)/.exec(text);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(0);
  });

  it('reflects elapsed seconds from the provided dataUpdatedAt (web-27-F6)', () => {
    vi.useFakeTimers();
    const fiveSecondsAgo = Date.now() - 5_000;
    render(<RefreshedStamp dataUpdatedAt={fiveSecondsAgo} />);
    // The interval fires once per second — advance 1s to let the ticker update.
    act(() => { vi.advanceTimersByTime(1_000); });
    // Elapsed is at least 5 seconds (could be 6 after the tick).
    const text = screen.getByText(/\d+/).textContent ?? '';
    const match = /(\d+)/.exec(text);
    expect(match).not.toBeNull();
    const elapsed = Number(match![1]);
    expect(elapsed).toBeGreaterThanOrEqual(5);
  });

  it('does not render the epoch value when dataUpdatedAt is 0 (WEB-BUG-020: falsy, not nullish)', () => {
    vi.useFakeTimers();
    // react-query's dataUpdatedAt is 0 (not null/undefined) until the first
    // fetch resolves, and resets to 0 on every query-key change. `?? now`
    // does not catch 0 (only null/undefined), so this must fall back via `||`.
    render(<RefreshedStamp dataUpdatedAt={0} />);
    const text = screen.getByText(/\d+/).textContent ?? '';
    const match = /(\d+)/.exec(text);
    expect(match).not.toBeNull();
    // With the bug, seconds = Math.floor((now - 0) / 1000) ≈ 1.75 billion.
    expect(Number(match![1])).toBeLessThan(60);
  });

  it('resets the counter when dataUpdatedAt prop changes to a newer value', () => {
    vi.useFakeTimers();
    const tenSecondsAgo = Date.now() - 10_000;
    const { rerender } = render(<RefreshedStamp dataUpdatedAt={tenSecondsAgo} />);
    act(() => { vi.advanceTimersByTime(1_000); });

    // Simulate a refetch: pass a fresh timestamp (now).
    const freshNow = Date.now();
    rerender(<RefreshedStamp dataUpdatedAt={freshNow} />);
    act(() => { vi.advanceTimersByTime(1_000); });

    // After the rerender with a fresh timestamp the elapsed should be near 0.
    const text = screen.getByText(/\d+/).textContent ?? '';
    const match = /(\d+)/.exec(text);
    const elapsed = Number(match![1]);
    expect(elapsed).toBeLessThan(5);
  });
});
