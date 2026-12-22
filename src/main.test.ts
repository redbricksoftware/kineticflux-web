import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { useAuthStore } from '@/auth/authStore';

vi.mock('@/app/App', () => ({ default: () => 'the app' }));

/** What only main.tsx sets up. Without it every test of its parts still passes. */
describe('the start of the app', () => {
  const original = window.location;
  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: original });
    document.body.innerHTML = '';
  });

  it('listens to the other tabs, and loads a page again that the Back button brings back blank', async () => {
    const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' }));
    await import('./main');
    await waitFor(() => expect(root).toHaveTextContent('the app'), { timeout: 10_000 });

    const replace = vi.fn();
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { ...original, replace, reload } });
    const cameBack = () => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    cameBack();
    expect(reload).not.toHaveBeenCalled();

    useAuthStore.setState({ user: { userId: 'anna' } as never, isLeaving: false });
    const otherTab = new BroadcastChannel('kf-session');
    otherTab.postMessage({ type: 'signed-out' });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    otherTab.close();

    cameBack();
    expect(reload).toHaveBeenCalledTimes(1);
  }, 20_000);
});
