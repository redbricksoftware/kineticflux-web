import { describe, it, expect } from 'vitest';
import type { Edge } from '@xyflow/react';
import { applyRunStyledEdges, edgeStyleForRun, withoutRunStyle } from './runStyledEdges';

describe('edgeStyleForRun', () => {
  it('returns empty style for pending / undefined target', () => {
    expect(edgeStyleForRun(undefined)).toEqual({});
    expect(edgeStyleForRun('pending')).toEqual({});
  });

  it('emerald for built', () => {
    expect(edgeStyleForRun('built')).toMatchObject({ stroke: '#10b981' });
  });

  it('red for failed and failed-handled', () => {
    expect(edgeStyleForRun('failed')).toMatchObject({ stroke: '#ef4444' });
    expect(edgeStyleForRun('failed-handled')).toMatchObject({ stroke: '#ef4444' });
  });

  it('blue for building', () => {
    expect(edgeStyleForRun('building')).toMatchObject({ stroke: '#3b82f6' });
  });

  it('amber for cancelled', () => {
    expect(edgeStyleForRun('cancelled')).toMatchObject({ stroke: '#f59e0b' });
  });

  it('grey-dashed for skipped', () => {
    expect(edgeStyleForRun('skipped')).toMatchObject({ stroke: '#9ca3af', strokeDasharray: expect.any(String) });
  });

  // WEB-ARCH-002: an edge into a cached (reused-from-prior-run) vertex DID
  // carry data — it should read as "data flowed", not fall through to the
  // default empty style that pending/never-reached edges get. Uses the same
  // blue-400 (#60a5fa) the read-only RunInspectCanvas snapshot already uses
  // for VertexResultStatusENUM.CACHED, keeping live-run and snapshot canvases
  // visually consistent. Distinct from building's blue-500 (#3b82f6).
  it('blue-400 for cached, distinct from building', () => {
    expect(edgeStyleForRun('cached')).toMatchObject({ stroke: '#60a5fa' });
    expect(edgeStyleForRun('cached').stroke).not.toBe(edgeStyleForRun('building').stroke);
  });
});

describe('applyRunStyledEdges', () => {
  const edge = (id: string, source: string, target: string, extra: Partial<Edge> = {}): Edge => ({
    id, source, target, ...extra,
  });

  it('returns edges unchanged in shape (id/source/target preserved)', () => {
    const edges = [edge('e1', 'a', 'b'), edge('e2', 'b', 'c')];
    const out = applyRunStyledEdges(edges, new Map());
    expect(out.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(out[0]!.source).toBe('a');
    expect(out[0]!.target).toBe('b');
  });

  it('colors each edge by its target vertex status', () => {
    const edges = [edge('e1', 'a', 'b'), edge('e2', 'b', 'c'), edge('e3', 'c', 'd')];
    const status = new Map([
      ['b', 'built' as const],
      ['c', 'failed' as const],
      ['d', 'pending' as const],
    ]);
    const out = applyRunStyledEdges(edges, status);
    expect(out[0]!.style).toMatchObject({ stroke: '#10b981' });
    expect(out[1]!.style).toMatchObject({ stroke: '#ef4444' });
    expect(out[2]).toBe(edges[2]);
    expect(out[2]!.style).toBeUndefined();
  });

  it('does not show the colours of an earlier run that were saved with the flow', () => {
    const edges = [edge('e1', 'a', 'b', { style: { stroke: '#f59e0b', strokeWidth: 2 } }), edge('e2', 'b', 'c', { style: { stroke: '#9ca3af', strokeDasharray: '6 4' } })];
    expect(applyRunStyledEdges(edges, new Map()).map((e) => e.style)).toEqual([undefined, undefined]);
    expect(applyRunStyledEdges(edges, new Map([['c', 'built']])).map((e) => e.style)).toEqual([undefined, { stroke: '#10b981', strokeWidth: 2 }]);
  });

  it('keeps an error edge recognizable without a run', () => {
    const [shown] = applyRunStyledEdges([edge('e1', 'a', 'b', { data: { kind: 'ERROR' } })], new Map());
    expect(shown?.style).toMatchObject({ stroke: '#ef4444', strokeDasharray: '6 4' });
  });
});

describe('withoutRunStyle', () => {
  it('takes the colours away and nothing else', () => {
    const e1: Edge = { id: 'e1', source: 'a', target: 'b', sourceHandle: 'body', targetHandle: 'source', data: { kind: 'DATA' } };
    expect(withoutRunStyle([{ ...e1, style: { stroke: '#f59e0b' } }, e1])).toStrictEqual([e1, e1]);
  });
});
