export interface PipAnchor {
  path: string;
  x: number;
  y: number;
  /** It stands for the fields inside of it too, which have no pip while their object is collapsed. */
  isCollapsed?: boolean;
}

const rowCenter = (pip: Element, canvas: SVGSVGElement): number => {
  const r = pip.getBoundingClientRect();
  return r.top + r.height / 2 - canvas.getBoundingClientRect().top;
};

/** Where a line from this pip of the source pane starts. */
export const sourceAnchor = (pip: HTMLElement, path: string, canvas: SVGSVGElement): PipAnchor => ({ path, x: 0, y: rowCenter(pip, canvas) });

/**
 * Find every [data-mapper-pip="true"] inside `paneEl`, returning their viewport
 * positions translated into the canvas SVG's local coordinate space.
 *
 * - For `side === 'source'`, we look for right-side pips (data-side="right") and
 *   anchor them at x=0 (left edge of the canvas, abutting the source pane).
 * - For `side === 'target'`, we look for left-side pips (data-side="left") and
 *   anchor them at x=canvasWidth (right edge of the canvas, abutting the target pane).
 */
export function collectPipAnchors(
  paneEl: HTMLElement | null,
  canvasEl: SVGSVGElement | null,
  side: 'source' | 'target',
): PipAnchor[] {
  if (!paneEl || !canvasEl) return [];
  const canvasRect = canvasEl.getBoundingClientRect();
  const out: PipAnchor[] = [];
  const dataSide = side === 'source' ? 'right' : 'left';
  paneEl.querySelectorAll<HTMLElement>(
    `[data-mapper-pip="true"][data-side="${dataSide}"]`,
  ).forEach((el) => {
    out.push({
      path: el.dataset['fieldPath']!,
      x: side === 'source' ? 0 : canvasRect.width,
      y: rowCenter(el, canvasEl),
      ...(el.dataset['collapsed'] && { isCollapsed: true }),
    });
  });
  return out;
}

/** Where the line of a source path starts: at its pip, or at that of the collapsed object it is in. */
export const anchorFor = (path: string, anchors: ReadonlyMap<string, PipAnchor>): PipAnchor | undefined =>
  anchors.get(path) ?? [...anchors.values()].find((a) => a.isCollapsed && (path.startsWith(`${a.path}.`) || path.startsWith(`${a.path}[`)));

export function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
}

/**
 * The line of a mapping, and where its buttons are. It ends with a level part beside its target field, and the
 * buttons are there: each target field has a row of its own, so those of two lines are never on top of each
 * other. Only for a second line to the same field (`isFirst` false) they are half way.
 */
export function mappingLine(s: PipAnchor, t: PipAnchor, isFirst: boolean): { path: string; right: number; y: number } {
  const width = t.x - s.x;
  const level = Math.min(LEVEL_PART, width / 3);
  return {
    path: `${bezierPath(s.x, s.y, t.x - level, t.y)} H ${t.x}`,
    right: isFirst ? t.x - 12 : s.x + (width - level) / 2 + 12,
    y: isFirst ? t.y : (s.y + t.y) / 2,
  };
}
const LEVEL_PART = 96;
