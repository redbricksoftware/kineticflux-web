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
import { useRevertFlow } from '../useFlowVersions';

vi.mock('@/api/client', () => ({ client: { post: vi.fn() } }));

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
