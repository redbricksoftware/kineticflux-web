import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SchemaConfigDTO, SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { getLatestVertexOutput } from '@/api/flows';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAlertStore } from '@/stores/alertStore';
import { httpStatusOf } from '@/lib/httpError';
import { useRunNodeStatusContext } from '../runs/RunEventsContext';
import { inferSchemaFromSample, recordSchemaOf } from './schema/inferSchemaFromSample';

/** Whether both are the same output of the same step. */
export const isSameUpstream = (a: SchemaConfigDTO | null, b: SchemaConfigDTO | null): boolean =>
  a?.kind === 'upstream' && b?.kind === 'upstream' && a.vertexId === b.vertexId && a.outputName === b.outputName;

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
 * An answer that comes after the modal was closed, after another source was
 * chosen, or after a later request is dropped.
 *
 * Inactive when `source` is null (the bound config isn't `kind:'upstream'`).
 */
export function useUpstreamSourceSync({ open, source, onResolved }: Args): { refresh: () => Promise<void>; isTooLarge: boolean } {
  const { id: flowId = '' } = useParams<{ id: string }>();
  const orgId = useActiveOrgId() ?? '';
  const runEvents = useRunNodeStatusContext();
  const { t } = useTranslation('canvas');
  const pushAlert = useAlertStore((s) => s.push);

  // Stable callback into the latest props so the effect doesn't refire on
  // every parent render. Update in useLayoutEffect (synchronous, before paint)
  // so any effect that fires in the same commit sees the latest values.
  const onResolvedRef = useRef(onResolved);
  const sourceRef = useRef(source);
  useLayoutEffect(() => {
    onResolvedRef.current = onResolved;
    sourceRef.current = source;
  });

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const lastRequestRef = useRef(0);
  /** The output that the last run gave and that was too large to be kept. */
  const [tooLarge, setTooLarge] = useState<SchemaConfigUpstreamDTO | null>(null);

  const fetchNow = useCallback(async (): Promise<void> => {
    const s = sourceRef.current;
    if (!s || !orgId || !flowId) return;
    const request = ++lastRequestRef.current;
    const isCurrent = () => mountedRef.current && request === lastRequestRef.current && isSameUpstream(sourceRef.current, s);
    try {
      const res = await getLatestVertexOutput(orgId, flowId, s.vertexId);
      if (!isCurrent()) return;
      // What was captured before stays then, with the time at which it was.
      const isTooLarge = Boolean(res.notKept?.everything || res.notKept?.fields.includes(s.outputName));
      setTooLarge(isTooLarge ? s : null);
      if (isTooLarge) return;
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
                ? recordSchemaOf(inferSchemaFromSample(handlePayload))
                : s.inferred)
            : inferSchemaFromSample(handlePayload);
      onResolvedRef.current({
        ...s,
        inferred,
        data: handlePayload ?? null,
        capturedFromRunId: res.flowRunId,
        capturedAt: res.capturedAt,
      });
    } catch (err: unknown) {
      if (!isCurrent()) return;
      // web-23-F3: distinguish benign no-output cases (null / 404) from real
      // errors. 404 means no run yet for this vertex — silently keep the cached
      // schema. For anything else (401, 403, 5xx) surface a non-blocking toast
      // so the user knows the Source pane may be stale.
      const status = httpStatusOf(err);
      if (status !== 404) {
        pushAlert({
          variant: 'error',
          title: t('dataMapper.source.upstreamRefreshFailed'),
        });
      }
      // Always keep the previously cached schema so the user can continue.
    }
  }, [orgId, flowId, t, pushAlert]);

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

  return { refresh: fetchNow, isTooLarge: isSameUpstream(tooLarge, source) };
}
