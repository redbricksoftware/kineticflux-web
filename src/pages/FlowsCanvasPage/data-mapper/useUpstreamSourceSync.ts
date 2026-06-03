import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useParams } from 'react-router';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { getLatestVertexOutput } from '@/api/flows';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useRunEventsContext } from '../runs/RunEventsContext';
import { inferSchemaFromSample } from './schema/inferSchemaFromSample';

interface Args {
  open: boolean;
  source: SchemaConfigUpstreamDTO | null;
  onResolved: (next: SchemaConfigUpstreamDTO) => void;
}

/**
 * Fetches the latest persisted output for the upstream vertex bound to a
 * Data Mapper's `source` input and pushes the result back into the modal's
 * config via `onResolved`.
 *
 * Triggers per spec §4.3:
 *  - modal `open` transitions to true
 *  - the canvas-reported `runStatus` flips to `'succeeded'` while open
 *  - the caller-invoked `refresh()` (e.g., a Refresh button)
 *
 * Inactive when `source` is null (the bound config isn't `kind:'upstream'`).
 */
export function useUpstreamSourceSync({ open, source, onResolved }: Args): { refresh: () => Promise<void> } {
  const { id: flowId = '' } = useParams<{ id: string }>();
  const orgId = useActiveOrgId() ?? '';
  const runEvents = useRunEventsContext();

  // Stable callback into the latest props so the effect doesn't refire on
  // every parent render. Update in useLayoutEffect (synchronous, before paint)
  // so any effect that fires in the same commit sees the latest values.
  const onResolvedRef = useRef(onResolved);
  const sourceRef = useRef(source);
  useLayoutEffect(() => {
    onResolvedRef.current = onResolved;
    sourceRef.current = source;
  });

  const fetchNow = useCallback(async (): Promise<void> => {
    const s = sourceRef.current;
    if (!s || !orgId || !flowId) return;
    try {
      const res = await getLatestVertexOutput(orgId, flowId, s.vertexId);
      // The endpoint returns the whole vertex outputs object keyed by handle
      // name. Pick the bound output handle and infer schema from it.
      const handlePayload = res.output ? res.output[s.outputName] : undefined;
      // R3 finding #1: guard length > 0 before inferring from first element so
      // an empty/sparse upstream array doesn't call inferSchemaFromSample(undefined).
      const inferred =
        handlePayload === undefined || handlePayload === null
          ? s.inferred
          : Array.isArray(handlePayload)
            ? (handlePayload.length > 0
                ? inferSchemaFromSample(handlePayload[0])
                : s.inferred)
            : inferSchemaFromSample(handlePayload);
      onResolvedRef.current({
        ...s,
        inferred,
        data: handlePayload ?? null,
        capturedFromRunId: res.flowRunId,
        capturedAt: res.capturedAt,
      });
    } catch {
      // Soft-fail: keep the current cached schema. The Source pane already
      // renders gracefully when `data` is null.
    }
  }, [orgId, flowId]);

  // Fire on modal open transition.
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current && source) {
      void fetchNow();
    }
    prevOpenRef.current = open;
  }, [open, source, fetchNow]);

  // Fire when a flow run reaches SUCCEEDED while the modal is open.
  const prevRunStatusRef = useRef(runEvents.runStatus);
  useEffect(() => {
    if (
      open
      && source
      && runEvents.runStatus === 'succeeded'
      && prevRunStatusRef.current !== 'succeeded'
    ) {
      void fetchNow();
    }
    prevRunStatusRef.current = runEvents.runStatus;
  }, [open, source, runEvents.runStatus, fetchNow]);

  return { refresh: fetchNow };
}
