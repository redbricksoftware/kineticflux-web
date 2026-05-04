/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, type ReactNode } from 'react';
import { useRunEvents, type RunEventsState } from './useRunEvents';

export const RunEventsContext = createContext<RunEventsState>({
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  lastEventId: null,
});

interface ProviderProps {
  orgId: string;
  flowRunId: string | null;
  children: ReactNode;
}

export function RunEventsProvider({ orgId, flowRunId, children }: ProviderProps) {
  const state = useRunEvents(orgId, flowRunId);
  return <RunEventsContext.Provider value={state}>{children}</RunEventsContext.Provider>;
}

export function useRunEventsContext(): RunEventsState {
  return useContext(RunEventsContext);
}
