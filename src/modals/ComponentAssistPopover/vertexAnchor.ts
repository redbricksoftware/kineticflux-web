/**
 * Pure geometry helpers for anchoring the ComponentAssistPopover to its
 * source vertex. Split out from the anchoring hook (`useVertexAnchorPosition`)
 * so the flow->screen math and viewport clamping are unit-testable without a
 * `ReactFlowProvider`.
 */

export const ANCHOR_MARGIN = 16;
export const ANCHOR_POPOVER_WIDTH = 320; // matches w-80
// Use the actual rendered height when available; fall back to a conservative
// value that accommodates the tallest variant (finding #14 — old 300px
// estimate was too small for taller popovers, causing off-screen clipping).
export const ANCHOR_POPOVER_HEIGHT = 480;

export interface AnchorNode {
  position: { x: number; y: number };
  measured?: { width?: number; height?: number };
}

/** Flow-space anchor point: the node's top-right corner. */
export function anchorFlowPosition(node: AnchorNode): { x: number; y: number } {
  return {
    x: node.position.x + (node.measured?.width ?? 0),
    y: node.position.y,
  };
}

export interface ViewportBounds {
  windowWidth: number;
  windowHeight: number;
  popoverWidth?: number;
  popoverHeight?: number;
  margin?: number;
}

/** Clamp a screen-space point so the popover never renders off-screen. */
export function clampToViewport(
  pos: { x: number; y: number },
  {
    windowWidth,
    windowHeight,
    popoverWidth = ANCHOR_POPOVER_WIDTH,
    popoverHeight = ANCHOR_POPOVER_HEIGHT,
    margin = ANCHOR_MARGIN,
  }: ViewportBounds,
): { x: number; y: number } {
  const maxX = Math.max(margin, windowWidth - popoverWidth - margin);
  const maxY = Math.max(margin, windowHeight - popoverHeight - margin);
  return {
    x: Math.min(Math.max(margin, pos.x), maxX),
    y: Math.min(Math.max(margin, pos.y), maxY),
  };
}
