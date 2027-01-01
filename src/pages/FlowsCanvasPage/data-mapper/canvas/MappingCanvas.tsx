import { useEffect, useRef, useState, useCallback, type RefObject } from 'react';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import { anchorFor, collectPipAnchors, bezierPath, mappingLine, sourceAnchor, type PipAnchor } from './handlePositions';
import { PillChain } from '../transforms/PillChain';

function anchorsEqual(a: PipAnchor[], b: PipAnchor[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.path !== b[i]!.path || a[i]!.x !== b[i]!.x || a[i]!.y !== b[i]!.y || a[i]!.isCollapsed !== b[i]!.isCollapsed) return false;
  }
  return true;
}

interface Props {
  sourcePaneRef: RefObject<HTMLDivElement | null>;
  targetPaneRef: RefObject<HTMLDivElement | null>;
  mappings: FieldMappingDTO[];
  onCreateMapping: (sourcePath: string, targetPath: string) => void;
  /** A source field was dropped beside the target fields. */
  onCreateField: (sourcePath: string) => void;
  onRemoveMapping: (id: string) => void;
  onOpenTransformEditor: (mappingId: string) => void;
}

export function MappingCanvas({
  sourcePaneRef, targetPaneRef, mappings, onCreateMapping, onCreateField, onRemoveMapping, onOpenTransformEditor,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [sources, setSources] = useState<PipAnchor[]>([]);
  const [targets, setTargets] = useState<PipAnchor[]>([]);
  const [drag, setDrag] = useState<{
    from: PipAnchor;
    to: { x: number; y: number };
    startClientX: number;
    startClientY: number;
  } | null>(null);

  // R3 finding #6: measure pip positions on actual size changes (ResizeObserver)
  // rather than on every render. The depless useEffect called setSources/setTargets
  // unconditionally — with the stable anchorsEqual guard that was fine for
  // correctness but still ran a DOM read on every render (layout thrash).
  // The panes have a fixed size, so a field that is added, renamed or scrolled
  // changes nothing for the ResizeObserver. The other two listeners see those.
  const remeasure = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    setSources(prev => {
      const next = collectPipAnchors(sourcePaneRef.current, svg, 'source');
      return anchorsEqual(prev, next) ? prev : next;
    });
    setTargets(prev => {
      const next = collectPipAnchors(targetPaneRef.current, svg, 'target');
      return anchorsEqual(prev, next) ? prev : next;
    });
  }, [sourcePaneRef, targetPaneRef]);

  useEffect(() => {
    // Measure immediately so the initial paint has anchors.
    remeasure();

    let rafId: number | null = null;
    const scheduleRemeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        remeasure();
      });
    };

    const observer = new ResizeObserver(scheduleRemeasure);
    const src = sourcePaneRef.current;
    const tgt = targetPaneRef.current;
    if (src) observer.observe(src);
    if (tgt) observer.observe(tgt);
    const rows = new MutationObserver(remeasure);
    const panes = [src, tgt].filter((pane) => pane !== null);
    for (const pane of panes) {
      rows.observe(pane, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-field-path'] });
      pane.addEventListener('scroll', remeasure, { capture: true, passive: true }); // of a list inside: it does not bubble
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
      rows.disconnect();
      for (const pane of panes) pane.removeEventListener('scroll', remeasure, { capture: true });
    };
  }, [remeasure, sourcePaneRef, targetPaneRef]);

  // Drag start (mousedown on a source pip).
  useEffect(() => {
    const sourcePane = sourcePaneRef.current;
    if (!sourcePane) return;

    const onMouseDown = (e: MouseEvent) => {
      const at = e.target as HTMLElement;
      if (e.button !== 0 || at.closest('button')) return;
      // The whole row of a field is a handle, not only its pip.
      const el = (at.closest('[data-mapper-row]') ?? at.closest('[data-mapper-pip]')?.parentElement)?.querySelector<HTMLElement>(
        '[data-mapper-pip="true"][data-side="right"]',
      );
      if (!el) return;
      // R3 finding #8: guard dataset access — don't use `!` on potentially missing attribute
      const path = el.dataset['fieldPath'];
      if (!path) return;
      if (!svgRef.current) return;
      const anchor = sourceAnchor(el, path, svgRef.current);
      e.preventDefault();
      setDrag({
        from: anchor,
        to: { x: anchor.x, y: anchor.y },
        startClientX: e.clientX,
        startClientY: e.clientY,
      });
    };
    sourcePane.addEventListener('mousedown', onMouseDown);
    return () => { sourcePane.removeEventListener('mousedown', onMouseDown); };
  }, [sourcePaneRef]);

  // Drag move + drop.
  useEffect(() => {
    if (!drag) return;
    const onMouseMove = (e: MouseEvent) => {
      const svg = svgRef.current;
      // R3 finding #8: guard svgRef.current — don't use `!` assertion
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      setDrag(d => d ? { ...d, to: { x: e.clientX - rect.left, y: e.clientY - rect.top } } : d);
    };
    const onMouseUp = (e: MouseEvent) => {
      const moved = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 4;
      const at = e.target as HTMLElement;
      const row = at.closest('[data-mapper-row]');
      const isInTarget = targetPaneRef.current?.contains(at) ?? false;
      const targetEl = (row ?? at.closest('[data-mapper-pip]')?.parentElement)?.querySelector<HTMLElement>(
        '[data-mapper-pip="true"][data-side="left"]',
      );
      if (targetEl) {
        // R3 finding #8: guard dataset access
        const targetPath = targetEl.dataset['fieldPath'];
        if (targetPath) {
          onCreateMapping(drag.from.path, targetPath);
        }
      } else if (isInTarget && !row) {
        onCreateField(drag.from.path);
      }
      if (moved) {
        // Suppress the trailing click after a real drag so Pip onClick doesn't also pick up the source.
        const suppressClick = (clickEvent: Event) => {
          clickEvent.stopPropagation();
          clickEvent.preventDefault();
        };
        window.addEventListener('click', suppressClick, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', suppressClick, { capture: true }), 0);
      }
      setDrag(null);
    };
    const target = targetPaneRef.current;
    target?.setAttribute('data-dropping', '');
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      target?.removeAttribute('data-dropping');
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [drag, onCreateMapping, onCreateField, targetPaneRef]);

  // R3 finding #9: build a Map<path, anchor> once per render instead of O(n·m)
  // find() per mapping per render.
  const sourceMap = new Map<string, PipAnchor>(sources.map(a => [a.path, a]));
  const targetMap = new Map<string, PipAnchor>(targets.map(a => [a.path, a]));

  const lines = mappings.flatMap((m, i) => {
    const s = anchorFor(m.sourcePath, sourceMap);
    const t = targetMap.get(m.targetPath);
    if (!s || !t) return [];
    return [{ m, line: mappingLine(s, t, mappings.findIndex((other) => other.targetPath === m.targetPath) === i) }];
  });

  return (
    <svg ref={svgRef} className="absolute inset-0 w-full h-full" data-testid="mapping-canvas">
      {lines.map(({ m, line }) => {
        const hasTransforms = (m.transforms?.length ?? 0) > 0;
        // W13: use CSS custom properties from the design system instead of magic hex
        const stroke = hasTransforms ? 'var(--color-amber-400, #f59e0b)' : 'var(--color-zinc-400, #a1a1aa)';
        return (
          <g key={m.id}>
            <path d={line.path} stroke={stroke} strokeWidth={hasTransforms ? 1.6 : 1.4} fill="none" />
            <path
              d={line.path}
              stroke="transparent" strokeWidth={10} fill="none"
              style={{ cursor: 'pointer' }}
              onClick={(e) => { e.stopPropagation(); onRemoveMapping(m.id); }}
              data-testid={`line-${m.id}`}
            />
          </g>
        );
      })}
      {/* After all lines: none of them goes over a button. */}
      {lines.map(({ m, line }) => (
        <foreignObject key={m.id} x={line.right - 160} y={line.y - 14} width={160} height={28} style={{ overflow: 'visible' }} className="pointer-events-none">
          <div className="flex h-full items-center justify-end">
            <div className="pointer-events-auto shrink-0">
              <PillChain
                steps={m.transforms}
                onClick={() => onOpenTransformEditor(m.id)}
                onAddClick={() => onOpenTransformEditor(m.id)}
                onRemove={() => onRemoveMapping(m.id)}
              />
            </div>
          </div>
        </foreignObject>
      ))}
      {drag && (
        <path
          d={bezierPath(drag.from.x, drag.from.y, drag.to.x, drag.to.y)}
          stroke="var(--color-indigo-500, #6366f1)" strokeWidth={1.6} fill="none" strokeDasharray="4,3"
        />
      )}
    </svg>
  );
}
