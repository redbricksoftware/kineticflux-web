import { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { makeAxiosError } from '@/test/makeAxiosError';
import { StepsTab } from '../index';
import type { StepsTraceResult } from '@/api/runs/useRunStepsTrace';
import type { ContentBlockRenderer } from '../renderers/types';

// ---------------------------------------------------------------------------
// Mock useRunStepsTrace
// ---------------------------------------------------------------------------

vi.mock('@/api/runs/useRunStepsTrace', () => ({
  useRunStepsTrace: vi.fn(),
}));

// Mock fetchEventSource (useRunEvents is called internally but won't actually
// open connections because useRunStepsTrace is fully mocked above)
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: vi.fn(() => new Promise(() => {})),
}));

// F3: wraps the REAL resolveRenderer in a vi.fn so every other test keeps
// dispatching to the real renderers, while a single dedicated test can swap
// in a mount-counting test double (and restore it) to prove BlockList rows
// aren't remounted across a truncation-window slide.
vi.mock('../renderers/registry', async () => {
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- vitest importActual generic requires inline import() type
  const actual = await vi.importActual<typeof import('../renderers/registry')>(
    '../renderers/registry',
  );
  return { ...actual, resolveRenderer: vi.fn(actual.resolveRenderer) };
});

import { useRunStepsTrace } from '@/api/runs/useRunStepsTrace';
import { resolveRenderer } from '../renderers/registry';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

function mockTrace(overrides: Partial<StepsTraceResult> = {}): StepsTraceResult {
  return {
    blocks: [],
    status: 'live',
    malformedLineCount: 0,
    showAllVertices: false,
    toggleShowAll: vi.fn(),
    retry: vi.fn(),
    ...overrides,
  };
}

function makeTextBlock(text = 'hello', vertexId = 'agent-1'): VertexContentBlockEvent {
  return {
    type: 'vertex-content-block',
    category: 'content',
    runId: 'run-1',
    vertexId,
    ts: '2026-05-23T21:14:32.001Z',
    block: { type: 'text-delta', text },
  };
}

// F3 helper: a renderer double that reports its OWN block text to `mountSpy`
// exactly once, on mount (empty-deps useEffect). If React remounts a row
// (key changed between renders) the effect re-fires and the same text is
// reported a second time; if the row is reconciled in place (stable key) it
// is not.
function makeMountTrackingRenderer(mountSpy: (text: string) => void): ContentBlockRenderer {
  const TestRenderer: ContentBlockRenderer = ({ block }) => {
    useEffect(() => {
      if (block.type === 'text-delta') mountSpy(block.text);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only by design
    }, []);
    return null;
  };
  return TestRenderer;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('StepsTab', () => {
  const Wrapper = makeWrapper();

  it('renders empty state when no blocks (live run, no blocks yet)', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'live' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument();
    expect(screen.getByText(/no content blocks emitted by this run yet/i)).toBeInTheDocument();
  });

  // F4(a): a regression that drops `liveExpected` from the forwarded call
  // silently re-enables the second, wasteful SSE subscription (see the
  // liveExpected doc comment in useRunStepsTrace.ts) — assert the FULL arg
  // list, not just that the hook was called.
  it.each([0, 2])('can show the other steps when this one has no blocks (web-055-02), with %i broken lines', (malformedLineCount) => {
    const toggleShowAll = vi.fn();
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ status: 'replay', malformedLineCount, toggleShowAll }));
    render(<StepsTab orgId="org-1" flowRunId="run-1" selectedVertexId="http-1" />, { wrapper: makeWrapper() });
    expect(screen.queryByText(/by this run/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all vertices' }));
    expect(toggleShowAll).toHaveBeenCalled();
  });

  it('forwards orgId, flowRunId, selectedVertexId, and liveExpected to useRunStepsTrace', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'live' }));

    render(
      <StepsTab orgId="org-1" flowRunId="run-1" selectedVertexId="agent-1" liveExpected={false} />,
      { wrapper: Wrapper },
    );

    expect(useRunStepsTrace).toHaveBeenCalledWith('org-1', 'run-1', 'agent-1', false);
  });

  // F1: when the trace artifact exists but EVERY JSONL line failed to parse,
  // useRunStepsTrace returns blocks=[] with malformedLineCount>0. The user
  // must see that the artifact was corrupt, not the generic "no steps yet"
  // empty state (which reads as "this run never emitted anything").
  it('renders the malformed-line warning (not the generic empty state) when blocks=[] and malformedLineCount>0', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [], status: 'replay', malformedLineCount: 5 }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByRole('alert')).toHaveTextContent(/5 blocks could not be parsed/i);
    // The generic "no content blocks emitted" body must NOT also render.
    expect(
      screen.queryByText(/no content blocks emitted by this run yet/i),
    ).not.toBeInTheDocument();
  });

  it('renders the unavailable state for finished runs without a step-trace artifact', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'unavailable' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/no steps yet/i)).toBeInTheDocument();
    expect(screen.getByText(/step trace unavailable for this run/i)).toBeInTheDocument();
  });

  it('renders loading state', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'loading' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/loading step trace/i)).toBeInTheDocument();
  });

  it('renders error state', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [], status: 'error' }));

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByText(/could not fetch the step trace/i)).toBeInTheDocument();
  });

  const busy = (status: number, message: string) => makeAxiosError(status, { code: 'STEP_TRACE_BUSY', message, retryAfterSeconds: 30 });
  it.each([
    [busy(429, 'You have opened this step trace again elsewhere.'), /opened this one in another window/],
    [busy(503, 'The server sends many step traces now.'), /server is sending too many step traces/],
    [makeAxiosError(), /network|connection/i],
    [makeAxiosError(502), /server/i],
  ])('says why the trace could not be fetched, and tries again when asked to (web-932-03, %#)', (error, why) => {
    const retry = vi.fn();
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ status: 'error', error, retry }));
    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });
    expect(screen.getByRole('alert')).toHaveTextContent(why);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('says why it takes long while it waits to try again', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ status: 'loading', error: busy(503, 'x'), triesAgainInSeconds: 30 }));
    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });
    expect(screen.getByRole('status')).toHaveTextContent(/server is sending too many step traces.*30 seconds/);
  });

  it('renders blocks via the registry for first-class types', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [makeTextBlock('hello world')], status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // TextDeltaRenderer renders the text
    expect(screen.getByText('hello world')).toBeInTheDocument();
  });

  it('renders Unknown hint fallback for unregistered custom hints', () => {
    const customBlock: VertexContentBlockEvent = {
      type: 'vertex-content-block',
      category: 'content',
      runId: 'run-1',
      vertexId: 'agent-1',
      ts: '2026-05-23T21:14:32.001Z',
      block: {
        type: 'custom',
        rendererHint: 'memory/retrieval-summary',
        payload: { count: 3 },
      },
    };
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [customBlock], status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // UnknownHintFallback renders "Unknown block: <hint>"
    expect(screen.getByText(/unknown block.*memory\/retrieval-summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy json/i })).toBeInTheDocument();
  });

  it('shows streaming indicator when status is live and blocks exist', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: [makeTextBlock('streaming text')], status: 'live' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getAllByText(/streaming/i).length).toBeGreaterThan(0);
  });

  it('filter pill shows selected vertex name; toggle calls toggleShowAll', () => {
    const toggleShowAll = vi.fn();
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('t', 'agent-1')],
        status: 'replay',
        showAllVertices: false,
        toggleShowAll,
      }),
    );

    render(
      <StepsTab orgId="org" flowRunId="r" selectedVertexId="agent-1" />,
      { wrapper: Wrapper },
    );

    // The filter pill text includes the vertex id and count
    expect(screen.getByText(/filtered to.*agent-1/i)).toBeInTheDocument();

    // Click the toggle button
    fireEvent.click(screen.getByRole('button', { name: /show all vertices/i }));
    expect(toggleShowAll).toHaveBeenCalledOnce();
  });

  it('filter pill shows allSummary when showAllVertices is true', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('t', 'agent-1'), makeTextBlock('t2', 'agent-2')],
        status: 'replay',
        showAllVertices: true,
        toggleShowAll: vi.fn(),
      }),
    );

    render(
      <StepsTab orgId="org" flowRunId="r" selectedVertexId="agent-1" />,
      { wrapper: Wrapper },
    );

    expect(screen.getByText(/all vertices.*2 blocks/i)).toBeInTheDocument();
  });

  // F2: when showAllVertices is true, the toggle button re-filters back to
  // selectedVertexId on click. It must use a dedicated action label — not
  // steps.filter.pill (the status-summary string) fed a fabricated `count: 0`.
  it('toggle button shows a "show only <vertex>" action label (not a fake-count pill) when showAllVertices is true', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('t', 'agent-1'), makeTextBlock('t2', 'agent-2')],
        status: 'replay',
        showAllVertices: true,
        toggleShowAll: vi.fn(),
      }),
    );

    render(
      <StepsTab orgId="org" flowRunId="r" selectedVertexId="agent-1" />,
      { wrapper: Wrapper },
    );

    const toggleButton = screen.getByRole('button', { name: /show only agent-1/i });
    expect(toggleButton).toBeInTheDocument();
    // Must not fabricate a "0 blocks" pill string.
    expect(screen.queryByText(/0 blocks/i)).not.toBeInTheDocument();
  });

  it('hard-caps the rendered blocks to the LAST N and shows a truncation notice (W27c, WEB-BUG-013)', () => {
    // 250 blocks > MAX_RENDERED_BLOCKS (200): only the LAST 200 render (the
    // tail — final answer / terminal error — is the most important part of a
    // long agent run) and a "showing last N of M" notice appears, so a huge
    // trace can't lock the tab AND the ending is never hidden.
    const many = Array.from({ length: 250 }, (_, i) => makeTextBlock(`line ${i}`, 'agent-1'));
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: many, status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    // Truncation notice present, citing both shown (200) and total (250).
    const notice = screen.getByRole('status');
    expect(notice).toHaveTextContent(/200/);
    expect(notice).toHaveTextContent(/250/);

    // Only the LAST 200 lines rendered; the tail (index 249, the terminal
    // block) is in, the head (index 0-49) is out.
    expect(screen.getByText('line 249')).toBeInTheDocument();
    expect(screen.getByText('line 50')).toBeInTheDocument();
    expect(screen.queryByText('line 49')).not.toBeInTheDocument();
    expect(screen.queryByText('line 0')).not.toBeInTheDocument();

    // The rest can be had here: the Artifacts tab does not list the trace (web-932-04).
    expect(notice).not.toHaveTextContent(/artifact/);
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier blocks' }));
    expect(screen.getByText('line 0')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  // F3: as a LIVE run's block count grows past MAX_RENDERED_BLOCKS (200), the
  // rendered window is `blocks.slice(-200)`, which slides forward with every
  // new block. A row's key must stay tied to its ABSOLUTE position in
  // `blocks`, not its position within the sliding slice — otherwise every
  // retained row remounts (dropping renderer-local state) on each new block.
  it('does not remount retained rows as the live truncation window slides', () => {
    const mountSpy = vi.fn<(text: string) => void>();
    const originalImpl = vi.mocked(resolveRenderer).getMockImplementation();
    // IMPORTANT: create the test-double component ONCE and always return the
    // SAME reference. React's reconciliation keys on (key, element TYPE)
    // together — a fresh component function per resolveRenderer() call would
    // force a remount on every render regardless of key stability, masking
    // the very thing this test is verifying.
    const TestRenderer = makeMountTrackingRenderer(mountSpy);
    vi.mocked(resolveRenderer).mockImplementation(() => TestRenderer);

    try {
      const blocksOfLength = (n: number) =>
        Array.from({ length: n }, (_, i) => makeTextBlock(`line ${i}`, 'agent-1'));

      // 201 blocks: rendered window = blocks[1..200] (slice(-200)); 'line 150'
      // is inside it.
      vi.mocked(useRunStepsTrace).mockReturnValue(
        mockTrace({ blocks: blocksOfLength(201), status: 'live' }),
      );
      const { rerender } = render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });
      expect(mountSpy).toHaveBeenCalledWith('line 150');
      mountSpy.mockClear();

      // One more block arrives: window slides to blocks[2..201]. 'line 150'
      // remains inside it, but its window-relative index shifted (150-1=149
      // -> 150-2=148) — only the ABSOLUTE-offset key keeps it from remounting.
      vi.mocked(useRunStepsTrace).mockReturnValue(
        mockTrace({ blocks: blocksOfLength(202), status: 'live' }),
      );
      rerender(<StepsTab orgId="org" flowRunId="r" />);

      expect(mountSpy).not.toHaveBeenCalledWith('line 150');
      // Sanity check: the newly-added tail block DID mount.
      expect(mountSpy).toHaveBeenCalledWith('line 201');
    } finally {
      vi.mocked(resolveRenderer).mockImplementation(originalImpl!);
    }
  });

  it('renders all blocks and no truncation notice when at or below the cap', () => {
    const some = Array.from({ length: 5 }, (_, i) => makeTextBlock(`b ${i}`, 'agent-1'));
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({ blocks: some, status: 'replay' }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('b 4')).toBeInTheDocument();
  });

  it('shows malformed-line warning when malformedLineCount > 0', () => {
    vi.mocked(useRunStepsTrace).mockReturnValue(
      mockTrace({
        blocks: [makeTextBlock('partial')],
        status: 'replay',
        malformedLineCount: 3,
      }),
    );

    render(<StepsTab orgId="org" flowRunId="r" />, { wrapper: Wrapper });

    expect(screen.getByRole('alert')).toHaveTextContent(/3 blocks could not be parsed/i);
  });

  it('marks a block that was shortened for the live view and says where the whole one will be (runner-255-01)', () => {
    const large = makeTextBlock('[391 KB, too long for the live view]');
    vi.mocked(useRunStepsTrace).mockReturnValue(mockTrace({ blocks: [makeTextBlock(), { ...large, block: { ...large.block, shortened: { originalBytes: 400_000 } } }] }));
    render(<StepsTab orgId="org-1" flowRunId="run-1" />, { wrapper: makeWrapper() });
    expect(screen.getAllByText(/Shortened/)).toHaveLength(1);
    expect(screen.getByText('Shortened for the live view, was 391 KB. The whole of it is in the Steps tab after the run.')).toBeInTheDocument();
  });
});
