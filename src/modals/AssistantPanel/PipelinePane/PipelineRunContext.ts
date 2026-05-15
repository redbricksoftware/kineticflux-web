import { createContext, useContext } from 'react';
import type { RunErrorSummary } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import type { VertexStatus, RunStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';

export interface PipelineRunContextValue {
  testRunId: string | null;
  runStatus: RunStatus;
  isInFlight: boolean;
  vertexStatus: ReadonlyMap<string, VertexStatus>;
  vertexError: ReadonlyMap<string, RunErrorSummary>;
  vertexDurationMs: ReadonlyMap<string, number>;
  /**
   * Parse + POST a flow run. Resolves with the new flowRunId or rejects with
   * a user-facing Error whose `message` is already i18n-resolved. The caller
   * is expected to render the error inline.
   */
  kickOff: (inputsJson: string) => Promise<string>;
}

export const PipelineRunContext = createContext<PipelineRunContextValue | null>(null);

export function usePipelineRunContext(): PipelineRunContextValue {
  const ctx = useContext(PipelineRunContext);
  if (!ctx) {
    throw new Error('usePipelineRunContext must be used inside <PipelineRunContext.Provider>');
  }
  return ctx;
}
