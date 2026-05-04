import { useEffect, useRef, useState } from 'react';
import type { RunEvent } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import type { RunStatus, VertexStatus } from './runStatus';

export interface RunEventsState {
  runStatus: RunStatus;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  lastEventId: string | null;
}

const VERTEX_STATUS_BY_EVENT: Partial<Record<RunEvent['type'], VertexStatus>> = {
  'vertex-started': 'building',
  'vertex-built': 'built',
  'vertex-failed': 'failed',
  'vertex-failed-handled': 'failed-handled',
  'vertex-cancelled': 'cancelled',
  'vertex-skipped': 'skipped',
};

const RUN_STATUS_BY_FINISH: Record<'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'CANCELLED', RunStatus> = {
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  TIMED_OUT: 'timed_out',
  CANCELLED: 'cancelled',
};

export function useRunEvents(orgId: string, flowRunId: string | null): RunEventsState {
  const [state, setState] = useState<RunEventsState>({
    runStatus: 'idle',
    vertexStatus: new Map(),
    lastEventId: null,
  });
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!flowRunId) {
      esRef.current?.close();
      esRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ runStatus: 'idle', vertexStatus: new Map(), lastEventId: null });
      return;
    }
    const url = `/organizations/${orgId}/runs/${flowRunId}/events`;
    const es = new EventSource(url, { withCredentials: true });
    esRef.current = es;

    const onTyped = (ev: MessageEvent) => {
      let parsed: RunEvent;
      try {
        parsed = JSON.parse(ev.data as string) as RunEvent;
      } catch {
        return;
      }
      setState((prev) => {
        const nextVertexStatus = new Map(prev.vertexStatus);
        let nextRunStatus = prev.runStatus;
        if (parsed.type === 'run-started') {
          nextRunStatus = 'running';
        } else if (parsed.type === 'run-finished') {
          nextRunStatus = RUN_STATUS_BY_FINISH[parsed.status];
        } else if ('vertexId' in parsed) {
          const vs = VERTEX_STATUS_BY_EVENT[parsed.type];
          if (vs) nextVertexStatus.set(parsed.vertexId, vs);
        }
        return {
          runStatus: nextRunStatus,
          vertexStatus: nextVertexStatus,
          lastEventId: ev.lastEventId || prev.lastEventId,
        };
      });
    };

    const types: RunEvent['type'][] = [
      'run-started',
      'vertex-started',
      'vertex-built',
      'vertex-failed',
      'vertex-failed-handled',
      'vertex-cancelled',
      'vertex-skipped',
      'run-finished',
    ];
    types.forEach((t) => es.addEventListener(t, onTyped as EventListener));

    return () => {
      types.forEach((t) => es.removeEventListener(t, onTyped as EventListener));
      es.close();
    };
  }, [orgId, flowRunId]);

  return state;
}
