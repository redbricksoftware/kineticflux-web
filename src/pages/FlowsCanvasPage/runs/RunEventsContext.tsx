/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, type ReactNode } from 'react';
import { useRunEvents, type RunEventsState } from './useRunEvents';

export const RunEventsContext = createContext<RunEventsState>({
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  loopProgress: new Map(),
  lastEventId: null,
  contentBlocks: [],
  logs: [],
});

interface ProviderProps {
  orgId: string;
  flowRunId: string | null;
  /**
   * Optimistic vertex-id to seed as `building` for the current run while we
   * wait for SSE to attach. Only honored when its caller-paired flowRunId
   * matches `flowRunId`; otherwise the caller should pass `null`.
   */
  seedBuildingVertexId?: string | null;
  children: ReactNode;
}

export function RunEventsProvider({ orgId, flowRunId, seedBuildingVertexId, children }: ProviderProps) {
  // WEB-PERF-009: no canvas consumer of this context reads `contentBlocks`
  // (grep confirms every useRunEventsContext() destructure elsewhere in
  // FlowsCanvasPage/ picks runStatus/vertexStatus/vertexErrors/
  // vertexOutputSummaries/loopProgress/logs — never contentBlocks), so skip
  // accumulating it here and avoid re-rendering every consumer on each
  // high-frequency vertex-content-block SSE event during LLM streaming.
  const state = useRunEvents(orgId, flowRunId, seedBuildingVertexId, false);
  return <RunEventsContext.Provider value={state}>{children}</RunEventsContext.Provider>;
}

export function useRunEventsContext(): RunEventsState {
  return useContext(RunEventsContext);
}
