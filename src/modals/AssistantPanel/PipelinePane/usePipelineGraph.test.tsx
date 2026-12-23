import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { flowQueryKey } from '@/api/flows/useFlow';
import { useAssistantStore } from '@/stores/assistantStore';
import { usePipelineGraph } from './usePipelineGraph';

vi.mock('@/api/flows', () => ({ getFlow: () => new Promise(() => {}) }));

const graph = (id: string) => ({ nodes: [{ id }], edges: [] });

it('shows the steps of the assistant only until the flow is loaded again (web-026-07)', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const load = (id: string, updatedAt: number) => act(async () => {
    qc.setQueryData(flowQueryKey('o', 'f'), { draftVersion: { data: graph(id) } }, { updatedAt });
    await new Promise((resolve) => setTimeout(resolve)); // the cache tells its readers in the next task
  });
  useAssistantStore.setState({ latestFlowSnapshot: null, streaming: null });
  const { result } = renderHook(() => usePipelineGraph('o', 'f'), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
  const shown = () => (result.current?.nodes as { id: string }[] | undefined)?.map((n) => n.id);
  expect(shown()).toBeUndefined();

  await load('saved', Date.now() - 1000);
  expect(shown()).toEqual(['saved']);

  const { setStreaming, setLatestFlowSnapshot } = useAssistantStore.getState();
  act(() => {
    setStreaming({ messageId: 'm', pendingFormCallId: null });
    setLatestFlowSnapshot(graph('step') as never);
  });
  await load('saved', Date.now() + 1000); // a lock, for example: the turn goes on
  expect(shown()).toEqual(['step']);

  act(() => {
    setLatestFlowSnapshot(graph('last step') as never);
    useAssistantStore.setState({ latestFlowSnapshotAt: Date.now() + 2000 });
    setStreaming(null);
  });
  expect(shown()).toEqual(['last step']);
  await load('edited since', Date.now() + 3000);
  expect(shown()).toEqual(['edited since']);
});
