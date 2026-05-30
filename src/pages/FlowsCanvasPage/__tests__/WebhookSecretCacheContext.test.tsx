import { describe, expect, it } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { WebhookSecretCacheProvider } from '../WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '../WebhookSecretCacheContext';

const wrapper = ({ children }: { children: ReactNode }) => (
  <WebhookSecretCacheProvider>{children}</WebhookSecretCacheProvider>
);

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
});
