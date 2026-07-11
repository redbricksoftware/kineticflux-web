import { describe, it, expect } from 'vitest';
import { anchorFlowPosition, clampToViewport, ANCHOR_MARGIN, ANCHOR_POPOVER_WIDTH, ANCHOR_POPOVER_HEIGHT } from './vertexAnchor';

describe('anchorFlowPosition', () => {
  it('anchors at the top-right corner of the node (position.x + measured width)', () => {
    const node = { position: { x: 100, y: 50 }, measured: { width: 200, height: 80 } };
    expect(anchorFlowPosition(node)).toEqual({ x: 300, y: 50 });
  });

  it('falls back to position.x when measured is absent (node not yet rendered)', () => {
    const node = { position: { x: 100, y: 50 } };
    expect(anchorFlowPosition(node)).toEqual({ x: 100, y: 50 });
  });

  it('falls back to position.x when measured.width is absent', () => {
    const node = { position: { x: 100, y: 50 }, measured: { height: 80 } };
    expect(anchorFlowPosition(node)).toEqual({ x: 100, y: 50 });
  });
});

describe('clampToViewport', () => {
  const bounds = { windowWidth: 1200, windowHeight: 800 };

  it('leaves a position that is already within bounds unchanged', () => {
    expect(clampToViewport({ x: 500, y: 300 }, bounds)).toEqual({ x: 500, y: 300 });
  });

  it('clamps a position past the right/bottom edge to the max allowed by popover size + margin', () => {
    const maxX = 1200 - ANCHOR_POPOVER_WIDTH - ANCHOR_MARGIN;
    const maxY = 800 - ANCHOR_POPOVER_HEIGHT - ANCHOR_MARGIN;
    expect(clampToViewport({ x: 5000, y: 5000 }, bounds)).toEqual({ x: maxX, y: maxY });
  });

  it('clamps a negative position up to the margin', () => {
    expect(clampToViewport({ x: -100, y: -50 }, bounds)).toEqual({ x: ANCHOR_MARGIN, y: ANCHOR_MARGIN });
  });

  it('falls back to margin (not a negative max) when the viewport is smaller than the popover', () => {
    // finding-#14-style guard: a tiny viewport must not produce max < margin.
    const tiny = { windowWidth: 100, windowHeight: 100 };
    expect(clampToViewport({ x: 5000, y: 5000 }, tiny)).toEqual({ x: ANCHOR_MARGIN, y: ANCHOR_MARGIN });
  });

  it('honors custom popoverWidth/popoverHeight/margin overrides', () => {
    const result = clampToViewport(
      { x: 5000, y: 5000 },
      { windowWidth: 1000, windowHeight: 1000, popoverWidth: 100, popoverHeight: 50, margin: 10 },
    );
    expect(result).toEqual({ x: 1000 - 100 - 10, y: 1000 - 50 - 10 });
  });
});
