import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/field-mapping.dto';
import { collectPipAnchors, bezierPath, type PipAnchor } from './handlePositions';
import { PillChain } from '../transforms/PillChain';

function anchorsEqual(a: PipAnchor[], b: PipAnchor[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.path !== b[i]!.path || a[i]!.x !== b[i]!.x || a[i]!.y !== b[i]!.y) return false;
  }
  return true;
}

interface Props {
  sourcePaneRef: RefObject<HTMLDivElement | null>;
  targetPaneRef: RefObject<HTMLDivElement | null>;
  mappings: FieldMappingDTO[];
  onCreateMapping: (sourcePath: string, targetPath: string) => void;
  onRemoveMapping: (id: string) => void;
  onOpenTransformEditor: (mappingId: string) => void;
}

export function MappingCanvas({
  sourcePaneRef, targetPaneRef, mappings, onCreateMapping, onRemoveMapping, onOpenTransformEditor,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [sources, setSources] = useState<PipAnchor[]>([]);
  const [targets, setTargets] = useState<PipAnchor[]>([]);
  const [drag, setDrag] = useState<{ from: PipAnchor; to: { x: number; y: number } } | null>(null);

  // Recompute pip positions on every render — cheap enough for Phase 1 scale (≤ ~100 pips).
  // 1c may switch to ResizeObserver for finer-grained layout.
  // Bail out when the new anchor list is shallow-equal to the previous one, otherwise
  // the unconditional setState would loop forever (new array identity every render).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional per Phase 1b plan: recompute pip anchors after every render; cheap at flat-object scale; 1c switches to ResizeObserver.
  useEffect(() => {
    setSources(prev => {
      const next = collectPipAnchors(sourcePaneRef.current, svgRef.current, 'source');
      return anchorsEqual(prev, next) ? prev : next;
    });
    setTargets(prev => {
      const next = collectPipAnchors(targetPaneRef.current, svgRef.current, 'target');
      return anchorsEqual(prev, next) ? prev : next;
    });
  });

  // Drag start (mousedown on a source pip).
  useEffect(() => {
    const sourcePane = sourcePaneRef.current;
    if (!sourcePane) return;

    const onMouseDown = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-mapper-pip="true"][data-side="right"]',
      );
      if (!el) return;
      const path = el.dataset['fieldPath']!;
      const anchor = sources.find(s => s.path === path);
      if (!anchor) return;
      e.preventDefault();
      setDrag({ from: anchor, to: { x: anchor.x, y: anchor.y } });
    };
    sourcePane.addEventListener('mousedown', onMouseDown);
    return () => { sourcePane.removeEventListener('mousedown', onMouseDown); };
  }, [sourcePaneRef, sources]);

  // Drag move + drop.
  useEffect(() => {
    if (!drag) return;
    const onMouseMove = (e: MouseEvent) => {
      const rect = svgRef.current!.getBoundingClientRect();
      setDrag(d => d ? { ...d, to: { x: e.clientX - rect.left, y: e.clientY - rect.top } } : d);
    };
    const onMouseUp = (e: MouseEvent) => {
      const targetEl = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-mapper-pip="true"][data-side="left"]',
      );
      if (targetEl) {
        const targetPath = targetEl.dataset['fieldPath']!;
        onCreateMapping(drag.from.path, targetPath);
      }
      setDrag(null);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [drag, onCreateMapping]);

  return (
    <svg ref={svgRef} className="absolute inset-0 w-full h-full" data-testid="mapping-canvas">
      {mappings.map((m) => {
        const s = sources.find(x => x.path === m.sourcePath);
        const t = targets.find(x => x.path === m.targetPath);
        if (!s || !t) return null;
        const hasTransforms = m.transforms.length > 0;
        const stroke = hasTransforms ? '#f59e0b' : '#a1a1aa';
        const midX = (s.x + t.x) / 2;
        const midY = (s.y + t.y) / 2;
        return (
          <g key={m.id}>
            <path d={bezierPath(s.x, s.y, t.x, t.y)} stroke={stroke} strokeWidth={hasTransforms ? 1.6 : 1.4} fill="none" />
            <path
              d={bezierPath(s.x, s.y, t.x, t.y)}
              stroke="transparent" strokeWidth={10} fill="none"
              style={{ cursor: 'pointer' }}
              onClick={(e) => { e.stopPropagation(); onRemoveMapping(m.id); }}
              data-testid={`line-${m.id}`}
            />
            <foreignObject x={midX - 80} y={midY - 14} width={160} height={28} style={{ overflow: 'visible' }}>
              <div className="flex justify-center pointer-events-auto">
                <PillChain
                  steps={m.transforms}
                  onClick={() => onOpenTransformEditor(m.id)}
                  onAddClick={() => onOpenTransformEditor(m.id)}
                />
              </div>
            </foreignObject>
          </g>
        );
      })}
      {drag && (
        <path
          d={bezierPath(drag.from.x, drag.from.y, drag.to.x, drag.to.y)}
          stroke="#6366f1" strokeWidth={1.6} fill="none" strokeDasharray="4,3"
        />
      )}
    </svg>
  );
}
