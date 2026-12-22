import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError } from 'axios';
import { httpStatusOf } from '@/lib/httpError';
import { fakeLocks } from '@/test/fakeLocks';
import { afterRunningRefresh, refreshOnceAcrossTabs } from './refreshLock';

const later = <T,>(value: T, ms = 20) => new Promise<T>((r) => setTimeout(() => r(value), ms));
const answer = (n: number) => ({ accessToken: `token-${n}` });

describe('refreshOnceAcrossTabs', () => {
  beforeEach(() => vi.stubGlobal('navigator', { locks: fakeLocks() }));
  afterEach(() => vi.unstubAllGlobals());

  it('tabs that wait for the refresh of another take its answer, for the cookie works once and svc counts the refreshes', async () => {
    let n = 0;
    const send = vi.fn(() => later(answer(++n)));
    const tabs = await Promise.all(Array.from({ length: 12 }, () => refreshOnceAcrossTabs(send)));
    expect(send).toHaveBeenCalledTimes(1);
    expect(tabs).toEqual(tabs.map(() => answer(1)));
  });

  it('a later refresh asks svc again', async () => {
    let n = 0;
    const send = vi.fn(() => later(answer(++n)));
    await refreshOnceAcrossTabs(send);
    await expect(refreshOnceAcrossTabs(send)).resolves.toEqual(answer(2));
  });

  it.each([401, 503, undefined])('they take its failure too (%s), and do not wait one after the other', async (status) => {
    const failure = new AxiosError('no', 'X', undefined, undefined, status ? ({ status } as never) : undefined);
    const send = vi.fn(() => later(null).then(() => Promise.reject(failure)));
    const tabs = await Promise.allSettled([1, 2, 3].map(() => refreshOnceAcrossTabs(send)));
    expect(send).toHaveBeenCalledTimes(1);
    for (const tab of tabs) {
      expect(tab.status).toBe('rejected');
      const { reason } = tab as PromiseRejectedResult;
      expect(axios.isAxiosError(reason)).toBe(true);
      expect(httpStatusOf(reason)).toBe(status);
    }
  });

  it('a tab that hears nothing from the one before it, which was closed, refreshes itself', async () => {
    let close!: () => void;
    void navigator.locks.request('kf-refresh', () => new Promise<void>((r) => (close = r)));
    const send = vi.fn(() => later(answer(1)));
    const tab = refreshOnceAcrossTabs(send);
    await later(null);
    expect(send).not.toHaveBeenCalled();
    close();
    await expect(tab).resolves.toEqual(answer(1));
  });

  it('and it passes on what it got to those that wait behind it', async () => {
    let close!: () => void;
    void navigator.locks.request('kf-refresh', () => new Promise<void>((r) => (close = r)));
    const send = vi.fn(() => later(answer(1)));
    const tabs = [refreshOnceAcrossTabs(send), refreshOnceAcrossTabs(send), refreshOnceAcrossTabs(send)];
    await later(null);
    close();
    await expect(Promise.all(tabs)).resolves.toEqual([answer(1), answer(1), answer(1)]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('closes its channel in the end, also after a failure', async () => {
    const opened: BroadcastChannel[] = [];
    const closed: unknown[] = [];
    vi.stubGlobal('BroadcastChannel', class extends BroadcastChannel {
      constructor(name: string) { super(name); opened.push(this); }
      override close() { closed.push(this); super.close(); }
    });
    await Promise.all([1, 2].map(() => refreshOnceAcrossTabs(() => later(answer(1)))));
    await Promise.allSettled([1, 2].map(() => refreshOnceAcrossTabs(() => Promise.reject(new Error('no')))));
    expect(opened).toHaveLength(4);
    expect(new Set(closed)).toEqual(new Set(opened));
  });

  it('a tab that sent nothing leaves it to the next one', async () => {
    const send = vi.fn(() => later(answer(1)));
    const left = refreshOnceAcrossTabs(() => later(undefined));
    await expect(refreshOnceAcrossTabs(send)).resolves.toEqual(answer(1));
    await expect(left).resolves.toBeUndefined();
  });

  it.each([
    ['locks', () => vi.stubGlobal('navigator', {})],
    ['BroadcastChannel', () => vi.stubGlobal('BroadcastChannel', undefined)],
  ])('without %s in the browser each tab refreshes on its own', async (_what, remove) => {
    remove();
    const send = vi.fn(() => later(answer(1)));
    await Promise.all([refreshOnceAcrossTabs(send), refreshOnceAcrossTabs(send)]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('afterRunningRefresh', () => {
  beforeEach(() => vi.stubGlobal('navigator', { locks: fakeLocks() }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits for the refresh of any tab, whose cookie would replace that of the sign-in', async () => {
    const order: string[] = [];
    const refresh = refreshOnceAcrossTabs(() => later(answer(1)).then((a) => (order.push('refreshed'), a)));
    await expect(afterRunningRefresh(() => Promise.resolve(order.push('signed in')))).resolves.toBe(2);
    await refresh;
    expect(order).toEqual(['refreshed', 'signed in']);
  });

  it('but not for ever', async () => {
    vi.useFakeTimers();
    void navigator.locks.request('kf-refresh', () => new Promise(() => {}));
    const signIn = vi.fn(() => Promise.resolve('ok'));
    const done = afterRunningRefresh(signIn);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(signIn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(done).resolves.toBe('ok');
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('signs in once also when that fails, and without locks in the browser', async () => {
    const refused = vi.fn(() => Promise.reject(new Error('wrong password')));
    await expect(afterRunningRefresh(refused)).rejects.toThrow('wrong password');
    expect(refused).toHaveBeenCalledTimes(1);
    vi.stubGlobal('navigator', {});
    await expect(afterRunningRefresh(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});
