import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { useRunSnapshot, dedupeVertexResults, siblingIterationPath } from '../useRunSnapshot';

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // web-29-F7: use JSX element, not a bare function call, so React's normal
  // element creation/reconciliation path is used.
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('useRunSnapshot', () => {
  it('returns loading state initially', () => {
    vi.mocked(client.get).mockImplementation(() => new Promise(() => {}));

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.flowRun).toBeUndefined();
  });

  it('returns run and vertex results on success', async () => {
    const mockRun = {
      flowRunId: 'run-1',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.flowRun?.flowRunId).toBe('run-1');
    expect(result.current.vertexResults).toHaveLength(1);
    expect(result.current.truncated).toBe(false);
  });

  it('sets truncated=true for a terminal run with no vertex results', async () => {
    const mockRun = {
      flowRunId: 'run-old',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-old'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.truncated).toBe(true);
    expect(result.current.vertexResults).toHaveLength(0);
  });

  it('does not set truncated for a running run with no vertex results yet', async () => {
    const mockRun = {
      flowRunId: 'run-live',
      status: RunStatusENUM.RUNNING,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-live'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.truncated).toBe(false);
  });

  it('returns error when API fails', async () => {
    const err = new Error('Server error');
    vi.mocked(client.get).mockRejectedValue(err);

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-1'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.error).toBeTruthy());
  });

  // VERTEXFIX Task 4: incomplete-data flag — terminal run, still-non-terminal
  // deduped vertex row(s).
  it('sets incomplete=true for a terminal run with a still-BUILDING vertex row', async () => {
    const mockRun = {
      flowRunId: 'run-incomplete',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT', iterationIndex: null, loopVertexId: null, eventSeq: '1' },
      { flowRunVertexResultId: 'vr-2', vertexId: 'v2', status: 'BUILDING', iterationIndex: null, loopVertexId: null, eventSeq: '2' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-incomplete'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.incomplete).toBe(true);
    expect(result.current.vertexResults).toHaveLength(2);
  });

  it('sets incomplete=false when every deduped vertex row is terminal', async () => {
    const mockRun = {
      flowRunId: 'run-complete',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
    const mockResults = [
      { flowRunVertexResultId: 'vr-1', vertexId: 'v1', status: 'BUILT', iterationIndex: null, loopVertexId: null, eventSeq: '1' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-complete'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.incomplete).toBe(false);
  });

  it('dedupes the legacy BUILDING stub so incomplete stays false once the real row is terminal', async () => {
    const mockRun = {
      flowRunId: 'run-legacy-stub',
      status: RunStatusENUM.SUCCEEDED,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };
    const mockResults = [
      { flowRunVertexResultId: 'stub', vertexId: 'v1', status: 'BUILDING', iterationIndex: 0, loopVertexId: null, eventSeq: '0' },
      { flowRunVertexResultId: 'real', vertexId: 'v1', status: 'BUILT', iterationIndex: null, loopVertexId: null, eventSeq: '3' },
    ];

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: mockResults });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-legacy-stub'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.vertexResults).toHaveLength(1);
    expect(result.current.vertexResults[0]?.status).toBe('BUILT');
    expect(result.current.incomplete).toBe(false);
  });

  it('does not set incomplete for a non-terminal run even before any results arrive', async () => {
    const mockRun = {
      flowRunId: 'run-live-2',
      status: RunStatusENUM.RUNNING,
      flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: mockRun })
      .mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunSnapshot('org-1', 'run-live-2'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.incomplete).toBe(false);
  });
});

// VERTEXFIX Task 4: dedupe collapses backend duplicate rows (see brief) to one
// row per logical (vertexId, iterationIndex) so downstream consumers (canvas
// border color, eye-icon gate, inspector panel) never see the BUILDING stub.
describe('dedupeVertexResults', () => {
  const base = {
    flowRunVertexResultId: 'vr',
    organizationId: 'org-1',
    flowRunId: 'run-1',
    componentId: 'core.logger',
    vendor: null,
    startedAt: null,
    finishedAt: null,
    durationMs: null,
    inputSummary: null,
    outputSummary: null,
    error: null,
    skipReason: null,
    reusedFromRunId: null,
    createdAt: '2026-07-01T00:00:00Z',
    inputTokens: '0',
    outputTokens: '0',
    cacheCreationTokens: '0',
    cacheReadTokens: '0',
    costMicros: '0',
    usageEventId: null,
    modelSlug: null,
    providerSlug: null,
    usageOccurredAt: null,
  };

  function row(overrides: Partial<FlowRunVertexResultDTO>): FlowRunVertexResultDTO {
    return {
      ...base,
      vertexId: 'v1',
      loopVertexId: null,
      iterationIndex: null,
      iterationTotal: null,
      status: VertexResultStatusENUM.BUILT,
      eventSeq: '1',
      ...overrides,
    } as FlowRunVertexResultDTO;
  }

  it('prefers a terminal-status row over a BUILDING row for the same vertex', () => {
    const building = row({ flowRunVertexResultId: 'stub', status: VertexResultStatusENUM.BUILDING, eventSeq: '2' });
    const built = row({ flowRunVertexResultId: 'real', status: VertexResultStatusENUM.BUILT, eventSeq: '1' });

    const result = dedupeVertexResults([building, built]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('real');
    expect(result[0]?.status).toBe(VertexResultStatusENUM.BUILT);
  });

  it('collapses the legacy iterationIndex:0/eventSeq:"0" BUILDING stub into the NULL-keyed terminal row', () => {
    const stub = row({
      flowRunVertexResultId: 'stub',
      iterationIndex: 0,
      eventSeq: '0',
      status: VertexResultStatusENUM.BUILDING,
    });
    const real = row({
      flowRunVertexResultId: 'real',
      iterationIndex: null,
      eventSeq: '5',
      status: VertexResultStatusENUM.FAILED,
    });

    const result = dedupeVertexResults([stub, real]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('real');
  });

  it('collapses the stub regardless of array order (NULL row first)', () => {
    const real = row({ flowRunVertexResultId: 'real', iterationIndex: null, eventSeq: '5', status: VertexResultStatusENUM.CACHED });
    const stub = row({ flowRunVertexResultId: 'stub', iterationIndex: 0, eventSeq: '0', status: VertexResultStatusENUM.BUILDING });

    const result = dedupeVertexResults([real, stub]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('real');
  });

  // Review finding (Task 4 follow-up): when BOTH rows in a group are
  // terminal (e.g. a duplicate write, or a retried vertex whose first
  // attempt FAILED and whose retry BUILT), the tie-break must go by highest
  // eventSeq — the most recently reported row — regardless of which status
  // "looks" more final. Every other dedupe test pairs terminal vs
  // non-terminal, so this is the only coverage of the terminal-vs-terminal
  // branch in `pickWinningRow`.
  it('tie-breaks two terminal rows in the same group by the highest eventSeq', () => {
    const olderFailed = row({
      flowRunVertexResultId: 'attempt-1',
      status: VertexResultStatusENUM.FAILED,
      eventSeq: '3',
    });
    const newerBuilt = row({
      flowRunVertexResultId: 'attempt-2-retry',
      status: VertexResultStatusENUM.BUILT,
      eventSeq: '7',
    });

    const result = dedupeVertexResults([olderFailed, newerBuilt]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('attempt-2-retry');
    expect(result[0]?.status).toBe(VertexResultStatusENUM.BUILT);
  });

  it('keeps loop iterations distinct even when one is BUILT and iterationIndex is 0', () => {
    const iter0 = row({
      flowRunVertexResultId: 'iter-0',
      vertexId: 'body-1',
      loopVertexId: 'loop-1',
      iterationIndex: 0,
      eventSeq: '0',
      status: VertexResultStatusENUM.BUILT,
    });
    const iter1 = row({
      flowRunVertexResultId: 'iter-1',
      vertexId: 'body-1',
      loopVertexId: 'loop-1',
      iterationIndex: 1,
      eventSeq: '1',
      status: VertexResultStatusENUM.BUILT,
    });

    const result = dedupeVertexResults([iter0, iter1]);

    expect(result).toHaveLength(2);
    expect(result.map((r) => r.iterationIndex).sort()).toEqual([0, 1]);
  });

  it('does not merge rows belonging to different vertexIds', () => {
    const v1 = row({ flowRunVertexResultId: 'r1', vertexId: 'v1' });
    const v2 = row({ flowRunVertexResultId: 'r2', vertexId: 'v2' });

    expect(dedupeVertexResults([v1, v2])).toHaveLength(2);
  });

  it('is a no-op for an already-deduped list', () => {
    const only = row({ flowRunVertexResultId: 'only' });

    expect(dedupeVertexResults([only])).toEqual([only]);
  });

  it('returns an empty array for an empty input', () => {
    expect(dedupeVertexResults([])).toEqual([]);
  });

  // R2 — the reason the grouping key moved off iterationIndex.
  it('keeps NESTED loop iterations distinct when they share an iterationIndex', () => {
    const outer0 = row({
      flowRunVertexResultId: 'n-0-0',
      vertexId: 'body-1',
      loopVertexId: 'inner-loop',
      iterationIndex: 0,
      loopIterationPath: '0.0',
      eventSeq: '1',
      status: VertexResultStatusENUM.BUILT,
    });
    const outer1 = row({
      flowRunVertexResultId: 'n-1-0',
      vertexId: 'body-1',
      loopVertexId: 'inner-loop',
      iterationIndex: 0,
      loopIterationPath: '1.0',
      eventSeq: '2',
      status: VertexResultStatusENUM.BUILT,
    });

    const result = dedupeVertexResults([outer0, outer1]);

    // Keyed on iterationIndex these collapsed to one row and pickWinningRow
    // discarded the other — the run viewer lost half the audit.
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.flowRunVertexResultId).sort()).toEqual(['n-0-0', 'n-1-0']);
  });

  it('still merges true duplicates that share a path', () => {
    const building = row({
      flowRunVertexResultId: 'dup-building',
      vertexId: 'body-1',
      loopVertexId: 'inner-loop',
      iterationIndex: 0,
      loopIterationPath: '1.0',
      eventSeq: '1',
      status: VertexResultStatusENUM.BUILDING,
    });
    const built = row({
      flowRunVertexResultId: 'dup-built',
      vertexId: 'body-1',
      loopVertexId: 'inner-loop',
      iterationIndex: 0,
      loopIterationPath: '1.0',
      eventSeq: '2',
      status: VertexResultStatusENUM.BUILT,
    });

    const result = dedupeVertexResults([building, built]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('dup-built');
  });

  it("groups a path of '0' with a pathless iterationIndex 0 — same iteration, different server builds", () => {
    const pathless = row({
      flowRunVertexResultId: 'old',
      vertexId: 'body-1',
      loopVertexId: 'loop-1',
      iterationIndex: 0,
      eventSeq: '1',
      status: VertexResultStatusENUM.BUILDING,
    });
    const withPath = row({
      flowRunVertexResultId: 'new',
      vertexId: 'body-1',
      loopVertexId: 'loop-1',
      iterationIndex: 0,
      loopIterationPath: '0',
      eventSeq: '2',
      status: VertexResultStatusENUM.BUILT,
    });

    expect(dedupeVertexResults([pathless, withPath])).toHaveLength(1);
  });

  // The legacy non-loop stub fold must survive the R2 backfill, which gave the
  // stub a path of '0' (from iterationIndex::text) while the real row kept null.
  // Consulting the path first would split the pair back apart.
  it('still folds the legacy non-loop stub into the NULL row after the backfill gave it a path', () => {
    const stub = row({
      flowRunVertexResultId: 'stub',
      vertexId: 'v1',
      loopVertexId: null,
      iterationIndex: 0,
      loopIterationPath: '0',
      eventSeq: '0',
      status: VertexResultStatusENUM.BUILDING,
    });
    const real = row({
      flowRunVertexResultId: 'real',
      vertexId: 'v1',
      loopVertexId: null,
      iterationIndex: null,
      loopIterationPath: null,
      eventSeq: '900',
      status: VertexResultStatusENUM.BUILT,
    });

    const result = dedupeVertexResults([stub, real]);

    expect(result).toHaveLength(1);
    expect(result[0]?.flowRunVertexResultId).toBe('real');
  });
});

describe('siblingIterationPath', () => {
  it('replaces the last segment — siblings of a nested loop share their ancestor prefix', () => {
    expect(siblingIterationPath('1.0', 2)).toBe('1.2');
    expect(siblingIterationPath('2.0.7', 3)).toBe('2.0.3');
  });

  it('is the plain index for a flat loop, matching what the runner sends', () => {
    expect(siblingIterationPath('0', 4)).toBe('4');
  });

  it('is a no-op round trip for the iteration it was derived from', () => {
    expect(siblingIterationPath('1.2', 2)).toBe('1.2');
  });

  it('returns null when there is nothing to derive from, so callers fall back to the index', () => {
    expect(siblingIterationPath(null, 1)).toBeNull();
    expect(siblingIterationPath('1.0', null)).toBeNull();
  });
});
