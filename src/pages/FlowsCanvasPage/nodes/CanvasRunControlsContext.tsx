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
  /** Resolves `true` on save success, `false` on failure — WEB-BUG-003: callers
   *  must gate the subsequent run on this before firing, so a failed save
   *  never lets the run mutation fire against the stale last-saved graph. */
  ensureSaved: () => Promise<boolean>;
  onRunStarted: (flowRunId: string, opts?: RunStartedOptions) => void;
  /**
   * Called by in-canvas node editors (ComponentNode.setInputValue) so that
   * inline edits are routed through the same dirty-tracking path as all other
   * canvas mutations.  The nodeId + inputName + value triple mirrors the shape
   * the parent FlowsCanvasInner uses in its `applyConfigPatchToVertex` callback.
   */
  onNodeInputChange: (nodeId: string, inputName: string, value: unknown) => void;
  /** For a value that the form of a card corrects by itself: written like an edit, but the flow is not unsaved for it. */
  onNodeInputNormalize: (nodeId: string, inputName: string, value: unknown) => void;
  /** Opens the canvas Authentication panel sidebar when available. */
  onOpenAuthPanel?: () => void;
  /** Opens the step settings panel focused on the given connection input. */
  onOpenNodeConnection?: (nodeId: string, inputName: string) => void;
}

const noopAsync = async (): Promise<boolean> => true;
const noop = (): void => {};

export const NO_RUN_CONTROLS: CanvasRunControls = {
  flowId: null,
  activeFlowRunId: null,
  canExecute: false,
  dirty: false,
  ensureSaved: noopAsync,
  onRunStarted: noop,
  onNodeInputChange: noop,
  onNodeInputNormalize: noop,
};

export const CanvasRunControlsContext = createContext<CanvasRunControls>(NO_RUN_CONTROLS);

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
