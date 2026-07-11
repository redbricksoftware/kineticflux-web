import { useInternalNode, useReactFlow, useViewport } from '@xyflow/react';
import { anchorFlowPosition, clampToViewport } from '../vertexAnchor';

/**
 * Live screen-space anchor for the ComponentAssistPopover, derived from the
 * open vertex's current flow-space position plus the canvas viewport.
 *
 * Re-renders on every viewport change (`useViewport`) and every change to the
 * anchored node (`useInternalNode`, keyed by id), so the popover tracks the
 * vertex through pan/zoom/drag instead of a screen position snapshotted once
 * at open-time (which went stale the moment the user panned the canvas).
 *
 * Returns null when no vertex is open or its node hasn't mounted yet — the
 * caller falls back to a static position in that case.
 */
export function useVertexAnchorPosition(vertexId: string | null): { x: number; y: number } | null {
  const { flowToScreenPosition } = useReactFlow();
  useViewport(); // subscribe so pan/zoom triggers a re-render
  const node = useInternalNode(vertexId ?? '');

  if (!vertexId || !node) return null;

  const screenPos = flowToScreenPosition(anchorFlowPosition(node));
  return clampToViewport(screenPos, {
    windowWidth: window.innerWidth,
    windowHeight: window.innerHeight,
  });
}
