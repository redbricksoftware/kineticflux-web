import { describe, expect, it, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { WebhookSecretCacheProvider } from '../WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '../WebhookSecretCacheContext';

const wrapper = ({ children }: { children: ReactNode }) => (
  <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
);

// Clear browser storage between tests so storage-absence assertions start clean.
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('WebhookSecretCacheContext', () => {
  it('stores signing and polling under one vertex key', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    act(() => {
      result.current.setSigning('wh1', 'sig-aaa');
      result.current.setPolling('wh1', 'poll-bbb');
    });
    expect(result.current.get('wh1')).toEqual({ signing: 'sig-aaa', polling: 'poll-bbb' });
  });

  it('setSigning does not overwrite polling and vice versa', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    act(() => {
      result.current.setSigning('wh1', 'sig-1');
      result.current.setPolling('wh1', 'poll-1');
      result.current.setSigning('wh1', 'sig-2');
    });
    expect(result.current.get('wh1')).toEqual({ signing: 'sig-2', polling: 'poll-1' });
  });

  it('bulkSet accepts entries with either or both secrets', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    act(() => {
      result.current.bulkSet([
        { vertexId: 'wh1', signingSecret: 'sig-1', pollingSecret: 'poll-1' },
        { vertexId: 'wh2', signingSecret: 'sig-2' }, // polling missing — pre-feature trigger
        { vertexId: 'wh3', pollingSecret: 'poll-3' }, // signing missing — polling-only mint
      ]);
    });
    expect(result.current.get('wh1')).toEqual({ signing: 'sig-1', polling: 'poll-1' });
    expect(result.current.get('wh2')).toEqual({ signing: 'sig-2' });
    expect(result.current.get('wh3')).toEqual({ polling: 'poll-3' });
  });

  it('returns undefined for unknown vertex', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    expect(result.current.get('nope')).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // SECURITY (web-04-F4): heap-only contract.
  //
  // Plaintext webhook signing/polling secrets MUST NEVER be written to
  // localStorage or sessionStorage (both are XSS-readable). The cache is
  // a React-state Map scoped to the FlowsCanvasPage mount — credentials live
  // only in the JS heap and are cleared when the user leaves the canvas.
  //
  // These tests use a distinctive sentinel so the assertion is unambiguous:
  // if any persistence layer is ever added to this provider, the tests below
  // will fail immediately. Verified to have teeth: temporarily adding
  //   localStorage.setItem('kf_test', SENTINEL_SIGNING)
  // inside bulkSet (or setSigning/setPolling) makes the assertions fail.
  // -------------------------------------------------------------------------

  const SENTINEL_SIGNING  = 'xSIGN-wh04f4-test-sentinel-HEAP-ONLY-abcd1234';
  const SENTINEL_POLLING  = 'xPOLL-wh04f4-test-sentinel-HEAP-ONLY-efgh5678';

  /** Snapshot every key+value in a Storage object as a JSON string. */
  function storageSnapshot(storage: Storage): string {
    const obj: Record<string, string> = {};
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)!;
      obj[k] = storage.getItem(k) ?? '';
    }
    return JSON.stringify(obj);
  }

  it('setSigning/setPolling secrets are NEVER written to localStorage (heap-only contract)', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    act(() => {
      result.current.setSigning('wh-sentinel', SENTINEL_SIGNING);
      result.current.setPolling('wh-sentinel', SENTINEL_POLLING);
    });
    // Confirm the value IS in the heap cache (so we're testing a real write).
    expect(result.current.get('wh-sentinel')).toEqual({
      signing: SENTINEL_SIGNING,
      polling: SENTINEL_POLLING,
    });
    // Assert the sentinel is absent from both XSS-readable storages.
    const ls = storageSnapshot(localStorage);
    const ss = storageSnapshot(sessionStorage);
    expect(ls).not.toContain(SENTINEL_SIGNING);
    expect(ls).not.toContain(SENTINEL_POLLING);
    expect(ss).not.toContain(SENTINEL_SIGNING);
    expect(ss).not.toContain(SENTINEL_POLLING);
  });

  it('bulkSet secrets are NEVER written to localStorage or sessionStorage (heap-only contract)', () => {
    const { result } = renderHook(() => useWebhookSecretCache(), { wrapper });
    act(() => {
      result.current.bulkSet([
        { vertexId: 'wh-bulk', signingSecret: SENTINEL_SIGNING, pollingSecret: SENTINEL_POLLING },
      ]);
    });
    // Confirm the value IS in the heap cache.
    expect(result.current.get('wh-bulk')).toEqual({
      signing: SENTINEL_SIGNING,
      polling: SENTINEL_POLLING,
    });
    // Assert the sentinel is absent from both XSS-readable storages.
    const ls = storageSnapshot(localStorage);
    const ss = storageSnapshot(sessionStorage);
    expect(ls).not.toContain(SENTINEL_SIGNING);
    expect(ls).not.toContain(SENTINEL_POLLING);
    expect(ss).not.toContain(SENTINEL_SIGNING);
    expect(ss).not.toContain(SENTINEL_POLLING);
  });
});
