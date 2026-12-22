import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPage, reloadWhenBroughtBack } from './loadPage';

describe('loadPage', () => {
  const original = window.location;
  const replace = vi.fn();
  const reload = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { replace, reload } });
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: original });
  });

  it('waits until React has unmounted the page', () => {
    loadPage('/login');
    expect(replace).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('loads a page again that the Back button brings back blank, and only such a page', () => {
    let leaving = false;
    reloadWhenBroughtBack(() => leaving);
    const show = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
    show(true);
    leaving = true;
    show(false);
    expect(reload).not.toHaveBeenCalled();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
