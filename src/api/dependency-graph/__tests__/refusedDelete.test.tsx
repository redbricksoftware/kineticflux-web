import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { client } from '@/api/client';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useDeleteConnectorInstance } from '@/api/connectors/useDeleteConnectorInstance';
import { useDeleteSecretRef } from '@/api/secret-refs/useSecretRefs';
import { connectorInstanceDependentsQueryKey, secretRefDependentsQueryKey } from '../useDependents';

const dependentFlows = [{ flowId: 'f1', vertexId: 'v1', componentName: 'HTTP', inputName: 'auth' }];

function setUp<T>(hook: () => T) {
  const queryClient = new QueryClient();
  const { result } = renderHook(hook, { wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> });
  return { queryClient, result };
}

describe('a delete that is refused because flows still depend on it (web-028-06)', () => {
  it.each([
    ['a connection', connectorInstanceDependentsQueryKey('org', 'x'), () => { const m = useDeleteConnectorInstance('org'); return () => m.mutateAsync({ connectorInstanceId: 'x' }); }],
    ['a secret', secretRefDependentsQueryKey('org', 'x'), () => { const m = useDeleteSecretRef('org'); return () => m.mutateAsync({ secretRefId: 'x' }); }],
  ])('makes the flows of the refusal known for %s', async (_name, key, hook) => {
    vi.spyOn(client, 'delete').mockRejectedValue(makeAxiosError(409, { code: 'DEPENDENT_FLOWS_EXIST', dependentFlows }));
    const { queryClient, result } = setUp(hook);
    queryClient.setQueryData(key, []);

    await act(() => result.current().catch(() => undefined));

    expect(queryClient.getQueryData(key)).toEqual(dependentFlows);
  });

  it('leaves them as they are after another error', async () => {
    vi.spyOn(client, 'delete').mockRejectedValue(makeAxiosError(500));
    const key = connectorInstanceDependentsQueryKey('org', 'x');
    const { queryClient, result } = setUp(() => useDeleteConnectorInstance('org'));
    queryClient.setQueryData(key, []);

    await act(() => result.current.mutateAsync({ connectorInstanceId: 'x' }).catch(() => undefined));

    expect(queryClient.getQueryData(key)).toEqual([]);
  });
});
