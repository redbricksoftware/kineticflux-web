import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { client } from '@/api/client';
import { isAxiosError } from 'axios';
import { shouldRetryQuery } from '@/api/queryClient';
import { httpStatusOf, structuredServerCodeOf } from '@/lib/httpError';
import { useRunEvents } from '@/api/runs/useRunEvents';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type StepsTraceStatus = 'live' | 'replay' | 'unavailable' | 'loading' | 'error';

export interface StepsTraceResult {
  blocks: VertexContentBlockEvent[];
  status: StepsTraceStatus;
  malformedLineCount: number;
  showAllVertices: boolean;
  toggleShowAll: () => void;
  /** Why the trace could not be fetched, also while it waits to try again. */
  error?: unknown;
  /** It waits so long to try again by itself. */
  triesAgainInSeconds?: number;
  retry: () => void;
}

/** For the whole download. svc breaks it off after 5 minutes. */
const TRACE_TIMEOUT_MS = 310_000;

/** How long svc asks to wait when it sends too many traces; undefined for any other error. */
function busySecondsOf(err: unknown): number | undefined {
  if (!isAxiosError(err) || structuredServerCodeOf(err) !== 'STEP_TRACE_BUSY') return undefined;
  const { retryAfterSeconds } = err.response!.data as { retryAfterSeconds?: unknown };
  return typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0 ? Math.min(retryAfterSeconds, 120) : 30;
}

/** The body of an error is text too, because the trace is asked for as text. */
function readErrorBody(err: unknown): void {
  if (!isAxiosError(err) || typeof err.response?.data !== 'string') return;
  try {
    err.response.data = JSON.parse(err.response.data) as unknown;
  } catch {
    // Not from svc, such as the page of a proxy.
  }
}

/** svc cannot tell the step of a line that it left out, so its marker is in the view of each. */
const ofStep = (blocks: VertexContentBlockEvent[], vertexId: string | undefined) =>
  vertexId ? blocks.filter((b) => b.vertexId === vertexId || b.vertexId === '') : blocks;

type ReplayData = {
  blocks: VertexContentBlockEvent[];
  malformedLineCount: number;
  status: 'replay' | 'unavailable';
};

// ---------------------------------------------------------------------------
// useRunStepsTrace
// ---------------------------------------------------------------------------

/**
 * Returns the step-trace content blocks for a run.
 *
 * - Live (RUNNING) runs: reads from the useRunEvents SSE accumulator (contentBlocks).
 *   No separate SSE connection is opened.
 * - Finished runs: reads the JSONL of the trace from svc, which has it in its store.
 *
 * The optional `vertexId` filters blocks to a single vertex; callers can
 * toggle this filter via the returned `toggleShowAll` / `showAllVertices` pair.
 *
 * `liveExpected` gates the live SSE subscription. RunInspectPage only mounts
 * the consuming tab AFTER its `isTerminalRunStatus(flowRun.status)` guard, so a
 * run viewed there is always finished — opening a second independent SSE just
 * to immediately receive a stream-closed is pure waste (and a needless svc
 * fanout subscriber). Pass `false` from terminal contexts to skip it; the
 * replay artifact path covers everything. Defaults to `true` so any future
 * live caller keeps the streaming behavior without opting in.
 */
export function useRunStepsTrace(
  orgId: string,
  flowRunId: string,
  vertexId?: string,
  liveExpected = true,
): StepsTraceResult {
  const [showAllVertices, setShowAllVertices] = useState(false);

  // Live path: subscribe to the SSE stream for the run. The RunInspectPage is
  // a separate page from the canvas, so we open an independent subscription
  // here. The SSE endpoint is the same as the canvas's; the svc fanout handles
  // multiple subscribers. Passing `null` for flowRunId when the run is not
  // live-expected makes useRunEvents skip the connection entirely (it early-
  // returns before constructing the AbortController + fetchEventSource).
  const liveState = useRunEvents(orgId, liveExpected ? (flowRunId ?? null) : null);
  // 'running' = SSE confirmed the run is in progress.
  // 'idle' = SSE hasn't received an event yet — this is ambiguous (connecting, or finished run
  // that closed the stream). We treat it as NOT active so the replay path runs immediately,
  // and if the run actually IS live, the SSE 'run-started' event will flip us to 'running'.
  const isActive = liveState.runStatus === 'running';

  // Replay path: enabled only when the run is terminal.
  const replayQuery = useQuery<ReplayData>({
    queryKey: ['runStepsTrace', orgId, flowRunId],
    enabled: Boolean(orgId && flowRunId) && !isActive,
    // The trace of a finished run does not change, but it is stored a moment after the end of the run.
    staleTime: ({ state }) => (state.data?.status === 'unavailable' ? 10_000 : 15 * 60_000),
    // Once more when svc sends too many, and not before it asks for that. A hidden window waits until it is
    // looked at, so two windows with the same trace do not take it from each other.
    retry: (failures, err) => (busySecondsOf(err) === undefined ? shouldRetryQuery(failures, err) : failures < 1),
    retryDelay: (_failures, err) => (busySecondsOf(err) ?? 1) * 1000,
    queryFn: async ({ signal }): Promise<ReplayData> => {
      // Through svc and not from the store: the content security policy of web allows no other origin.
      let text: string;
      try {
        text = (await client.get<string>(`/organizations/${orgId}/runs/${flowRunId}/step-trace`, { signal, responseType: 'text', timeout: TRACE_TIMEOUT_MS })).data;
      } catch (err) {
        // None was written, or it has expired.
        if (httpStatusOf(err) === 404) return { blocks: [], malformedLineCount: 0, status: 'unavailable' };
        readErrorBody(err);
        throw err;
      }
      const lines = text.split('\n').filter((l) => l.trim().length > 0);

      const blocks: VertexContentBlockEvent[] = [];
      let malformed = 0;
      const WARN_SAMPLE_LIMIT = 3;
      for (const line of lines) {
        try {
          blocks.push(JSON.parse(line) as VertexContentBlockEvent);
        } catch {
          malformed++;
          if (import.meta.env.DEV && malformed <= WARN_SAMPLE_LIMIT) {
            console.warn(
              `[useRunStepsTrace] malformed JSONL line #${malformed} dropped:`,
              line.slice(0, 80),
            );
          }
        }
      }
      if (import.meta.env.DEV && malformed > 0) {
        console.warn(
          `[useRunStepsTrace] ${malformed} malformed JSONL line(s) dropped in run ${flowRunId}`,
        );
      }

      return { blocks, malformedLineCount: malformed, status: 'replay' };
    },
  });

  // ---------------------------------------------------------------------------
  // Compose result
  // ---------------------------------------------------------------------------

  const toggleShowAll = () => setShowAllVertices((v) => !v);
  const effectiveVertexId = showAllVertices ? undefined : vertexId;

  const retry = () => void replayQuery.refetch();
  const view = { blocks: [], malformedLineCount: 0, showAllVertices, toggleShowAll, retry };

  if (isActive) {
    return { ...view, blocks: ofStep(liveState.contentBlocks, effectiveVertexId), status: 'live' };
  }

  if (replayQuery.isLoading || replayQuery.isFetching) {
    const error = replayQuery.failureReason;
    return { ...view, status: 'loading', error, triesAgainInSeconds: busySecondsOf(error) };
  }

  if (replayQuery.isError) {
    return { ...view, status: 'error', error: replayQuery.error };
  }

  if (!replayQuery.data) {
    return { ...view, status: 'loading' };
  }

  const { blocks: replayBlocks, malformedLineCount, status } = replayQuery.data;
  return { ...view, blocks: ofStep(replayBlocks, effectiveVertexId), status, malformedLineCount };
}
