/* eslint-disable react-refresh/only-export-components -- context + hook co-locate per React context pattern */
import { createContext, useContext, type ReactNode } from 'react';

export interface RunStartedOptions {
  /**
   * Per-vertex play paths (e.g. <VertexRunButton>) pass the target vertex so
   * the canvas can paint a `building` border on click — before SSE attaches.
   */
  seedBuildingVertexId?: string;
}

export interface CanvasRunControls {
  flowId: string | null;
  activeFlowRunId: string | null;
  canExecute: boolean;
  dirty: boolean;
  ensureSaved: () => Promise<void>;
  onRunStarted: (flowRunId: string, opts?: RunStartedOptions) => void;
}

const noopAsync = async (): Promise<void> => {};
const noop = (): void => {};

export const CanvasRunControlsContext = createContext<CanvasRunControls>({
  flowId: null,
  activeFlowRunId: null,
  canExecute: false,
  dirty: false,
  ensureSaved: noopAsync,
  onRunStarted: noop,
});

export function CanvasRunControlsProvider({
  value,
  children,
}: {
  value: CanvasRunControls;
  children: ReactNode;
}) {
  return (
    <CanvasRunControlsContext.Provider value={value}>
      {children}
    </CanvasRunControlsContext.Provider>
  );
}

export function useCanvasRunControls(): CanvasRunControls {
  return useContext(CanvasRunControlsContext);
}
