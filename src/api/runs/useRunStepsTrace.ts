import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { client } from '@/api/client';
import { isSafeSignedUrl, ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES } from '@/lib/isSafeSignedUrl';
import type { RunArtifactResponseDTO } from '@kineticflux/shared-dto/run-artifact/dto/run-artifact.response.dto';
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
}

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
 * - Finished runs: fetches the step-trace artifact JSONL from S3 via the signed-URL
 *   pattern used by §1.9 ArtifactsTab.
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
    staleTime: 15 * 60 * 1000, // 15 min — signed URLs have typical 15-min TTL
    queryFn: async ({ signal }): Promise<ReplayData> => {
      // 1. List artifacts for the run.
      const listRes = await client.get<RunArtifactResponseDTO[]>(
        `/organizations/${orgId}/runs/${flowRunId}/artifacts`,
      );
      const rows: RunArtifactResponseDTO[] = Array.isArray(listRes.data) ? listRes.data : [];

      // 2. Find the step-trace row (kind='step-trace').
      const traceRow = rows.find(
        (r) => (r.metadataJson as { kind?: string } | null)?.kind === 'step-trace',
      );
      if (!traceRow) {
        return { blocks: [], malformedLineCount: 0, status: 'unavailable' };
      }

      // 3. Re-mint signed URL via the single-GET endpoint (§1.9 pattern).
      const singleRes = await client.get<RunArtifactResponseDTO>(
        `/organizations/${orgId}/artifacts/${traceRow.runArtifactId}`,
      );
      const signedUrl = singleRes.data.signedUrl;
      if (!signedUrl) {
        return { blocks: [], malformedLineCount: 0, status: 'unavailable' };
      }

      // 4. Fetch JSONL and parse line-by-line. Reject anything but an https,
      // S3-host signed URL before touching the network (W18 / web-findings
      // HIGH-1; host allowlist added under WEB-SEC-024).
      if (!isSafeSignedUrl(signedUrl, ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES)) {
        return { blocks: [], malformedLineCount: 0, status: 'unavailable' };
      }
      // Thread react-query's AbortSignal so unmounting / re-keying mid-download
      // cancels the in-flight read instead of leaking it (W19).
      const text = await fetch(signedUrl, { signal }).then((r) => r.text());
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

  if (isActive) {
    const filtered = effectiveVertexId
      ? liveState.contentBlocks.filter((b) => b.vertexId === effectiveVertexId)
      : liveState.contentBlocks;
    return { blocks: filtered, status: 'live', malformedLineCount: 0, showAllVertices, toggleShowAll };
  }

  if (replayQuery.isLoading || replayQuery.isFetching) {
    return { blocks: [], status: 'loading', malformedLineCount: 0, showAllVertices, toggleShowAll };
  }

  if (replayQuery.isError) {
    return { blocks: [], status: 'error', malformedLineCount: 0, showAllVertices, toggleShowAll };
  }

  if (!replayQuery.data) {
    return { blocks: [], status: 'loading', malformedLineCount: 0, showAllVertices, toggleShowAll };
  }

  const { blocks: replayBlocks, malformedLineCount, status } = replayQuery.data;
  const filteredReplay = effectiveVertexId
    ? replayBlocks.filter((b) => b.vertexId === effectiveVertexId)
    : replayBlocks;

  return { blocks: filteredReplay, status, malformedLineCount, showAllVertices, toggleShowAll };
}
