import { StrictMode, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { client } from '@/api/client';
import { useCreateFlow } from '../useCreateFlow';
import { useDuplicateFlow } from '../useDuplicateFlow';
import { usePublishFlow } from '../usePublishFlow';
import { useRotatePollingSecret } from '@/api/triggers/useRotatePollingSecret';
import { useRotateWebhookSecret } from '@/api/triggers/useRotateWebhookSecret';
import { waitingFor } from '@/canvas/triggerSecretHandover';
import { useRevertFlow } from '../useFlowVersions';
import { useUpdateFlow } from '../useUpdateFlow';

vi.mock('@/api/client', () => ({ client: { post: vi.fn(), patch: vi.fn() } }));

// svc tells a new trigger's secrets once, in the answer that created it (svc-056-01).
const answer = { data: { flowId: 'f1', triggerSecrets: { hook: { signingSecret: 'sign', pollingSecret: 'poll' } } } };
const providers = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
const canvas = (flowId: string) => ({ children }: { children: ReactNode }) => (
  <StrictMode>{providers({ children: <WebhookSecretCacheProvider flowId={flowId}>{children}</WebhookSecretCacheProvider> })}</StrictMode>
);
const cachedIn = (flowId: string) => renderHook(() => useWebhookSecretCache(), { wrapper: canvas(flowId) }).result.current.get('hook');

beforeEach(() => void vi.mocked(client.post).mockReset().mockResolvedValue(answer));

it.each([
  ['created', () => useCreateFlow('o1'), { name: 'x' }],
  ['duplicated', () => useDuplicateFlow('o1'), 'f0'],
] as const)('the canvas of a %s flow shows them when it opens, once', async (_how, useAction, input) => {
  const { result } = renderHook(useAction as () => { mutateAsync: (v: unknown) => Promise<unknown> }, { wrapper: providers });
  await act(() => result.current.mutateAsync(input));
  expect(cachedIn('another')).toBeUndefined();
  expect(cachedIn('f1')).toEqual({ signing: 'sign', polling: 'poll' });
  expect(cachedIn('f1')).toBeUndefined();
});

it.each([
  ['publishing', usePublishFlow, undefined],
  ['a revert', useRevertFlow, 'v1'],
] as const)('%s puts them into the open canvas', async (_how, useAction, input) => {
  const { result } = renderHook(
    () => ({ action: (useAction as typeof useRevertFlow)('o1', 'f1'), cache: useWebhookSecretCache() }),
    { wrapper: canvas('f1') },
  );
  await act(() => result.current.action.mutateAsync(input as string));
  expect(result.current.cache.get('hook')).toEqual({ signing: 'sign', polling: 'poll' });
});

// A mutation keeps its answer while its page is open, and 5 minutes after that (web-908-02).
it.each([
  ['creating', () => useCreateFlow('o1'), {}],
  ['duplicating', () => useDuplicateFlow('o1'), 'f0'],
  ['saving', () => useUpdateFlow('o1', 'f1'), {}],
  ['publishing', () => usePublishFlow('o1', 'f1'), undefined],
  ['a revert', () => useRevertFlow('o1', 'f1'), 'v1'],
  ['a new signing secret', () => useRotateWebhookSecret('o1', 'f1'), { vertexId: 'hook' }],
  ['a new polling key', () => useRotatePollingSecret('o1', 'f1'), { vertexId: 'hook' }],
] as const)('%s leaves no secret in the cache of mutations', async (_how, useAction, input) => {
  vi.mocked(client.patch).mockImplementation((url) => Promise.resolve(url.endsWith('/rotate') ? { data: { flowId: 'f1', signingSecret: 'sign', pollingSecret: 'poll' } } : answer));
  const qc = new QueryClient();
  const { result } = renderHook(useAction as () => { mutateAsync: (v: unknown) => Promise<unknown> }, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <WebhookSecretCacheProvider flowId="other">{children}</WebhookSecretCacheProvider>
      </QueryClientProvider>
    ),
  });
  await act(() => result.current.mutateAsync(input));
  const kept = JSON.stringify(qc.getMutationCache().getAll().map((m) => m.state));
  expect(kept).toContain('"flowId":"f1"');
  expect(kept).not.toMatch(/"sign"|"poll"/);
});

it('a flow whose canvas is never opened loses them after five minutes', async () => {
  vi.useFakeTimers();
  try {
    const { result } = renderHook(() => useCreateFlow('o1'), { wrapper: providers });
    await act(() => result.current.mutateAsync({ name: 'x' } as never));
    vi.advanceTimersByTime(3 * 60_000);
    expect(waitingFor('f1')).toHaveLength(1);
    // Told again meanwhile: the time counts from the last.
    await act(() => result.current.mutateAsync({ name: 'x' } as never));
    vi.advanceTimersByTime(4 * 60_000);
    expect(waitingFor('f1')).toHaveLength(1);
    vi.advanceTimersByTime(60_000);
    expect(waitingFor('f1')).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});
