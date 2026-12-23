import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PipelinePane } from './PipelinePane';

vi.mock('@/api/flows/useFlow', () => ({
  useFlow: () => ({
    data: {
      draftVersion: {
        data: {
          nodes: [],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
      },
    },
  }),
}));

vi.mock('./MiniCanvas', () => ({
  MiniCanvas: () => <div data-testid="mock-mini-canvas" />,
}));

vi.mock('./usePipelineRun', () => ({
  usePipelineRun: () => ({
    testRunId: null,
    runStatus: 'idle',
    isInFlight: false,
    vertexStatus: new Map(),
    vertexError: new Map(),
    vertexDurationMs: new Map(),
    kickOff: async () => 'run-1',
  }),
}));

describe('PipelinePane', () => {
  it('renders the test header and the mini-canvas, with no drawer initially', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PipelinePane orgId="org-1" flowId="flow-1" canvasDirty={false} />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId('pipeline-pane')).toBeInTheDocument();
    expect(screen.getByTestId('pipeline-test-button')).toBeInTheDocument();
    expect(screen.getByTestId('mock-mini-canvas')).toBeInTheDocument();
    expect(screen.queryByTestId('vertex-inspector-drawer')).not.toBeInTheDocument();
  });
});
