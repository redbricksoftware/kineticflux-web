import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';

const accessTokenOf = (sub: string) => {
  const part = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  return `${part({ alg: 'HS256' })}.${part({ sub, username: sub, permissions: [], userPermissions: [], exp: Math.floor(Date.now() / 1000) + 900 })}.sig`;
};

vi.mock('@/app/App', () => ({ default: () => 'the app' }));

/** What only main.tsx sets up. Without it every test of its parts still passes. */
describe('the start of the app', () => {
  const original = window.location;
  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: original });
    document.body.innerHTML = '';
    vi.resetModules(); // main.tsx runs when it is imported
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

    const { useAuthStore } = await import('@/auth/authStore'); // the one that main.tsx uses
    useAuthStore.setState({ user: { userId: 'anna' } as never, isLeaving: false });
    const otherTab = new BroadcastChannel('kf-session');
    otherTab.postMessage({ type: 'signed-out' });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    otherTab.close();

    cameBack();
    expect(reload).toHaveBeenCalledTimes(1);
  }, 20_000);

  it('listens to the other tabs from the first moment, not only when it knows who is signed in', async () => {
    document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' }));
    const replace = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { ...original, replace } });
    const otherTab = new BroadcastChannel('kf-session');
    server.use(http.post('*/auth/refresh_token', async () => {
      otherTab.postMessage({ type: 'signed-out' });
      await new Promise((r) => setTimeout(r, 50));
      return HttpResponse.json({ accessToken: accessTokenOf('anna'), user: { userId: 'anna' } });
    }));
    await import('./main');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'), { timeout: 10_000 });
    otherTab.close();
  }, 20_000);
});
