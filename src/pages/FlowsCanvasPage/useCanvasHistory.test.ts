import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import { isEditableKeyboardTarget, MAX_CANVAS_HISTORY, useCanvasHistory } from './useCanvasHistory';

const makeNode = (id: string, x = 0, y = 0, data: Record<string, unknown> = {}): Node => ({
  id,
  type: 'component',
  position: { x, y },
  data: { componentId: 'core.http', ...data },
});

const makeEdge = (id: string, source: string, target: string): Edge => ({
  id,
  source,
  target,
});

describe('useCanvasHistory', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks undo and redo for discrete graph changes and clears redo on new edit', () => {
    const { result } = renderHook(() => useCanvasHistory());
    const n1 = makeNode('n1');
    const n2 = makeNode('n2', 200, 0);
    const e1 = makeEdge('e1', 'n1', 'n2');

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    act(() => result.current.pushSnapshot([n1], []));
    act(() => result.current.pushSnapshot([n1, n2], []));
    expect(result.current.canUndo).toBe(true);

    let restored = null as ReturnType<typeof result.current.undo>;
    act(() => {
      restored = result.current.undo([n1, n2], [e1]);
    });
    expect(restored?.nodes).toHaveLength(2);
    expect(restored?.edges).toHaveLength(0);
    expect(result.current.canRedo).toBe(true);

    let redone = null as ReturnType<typeof result.current.redo>;
    act(() => {
      redone = result.current.redo([n1, n2], []);
    });
    expect(redone?.edges).toEqual([e1]);

    act(() => {
      result.current.undo([n1, n2], [e1]);
      result.current.pushSnapshot([n1, n2], []);
    });
    expect(result.current.canRedo).toBe(false);
  });

  it('records a drag as a single entry only when positions actually changed', () => {
    const { result } = renderHook(() => useCanvasHistory());
    const before = [makeNode('n1', 10, 20)];
    const moved = [makeNode('n1', 210, 120)];

    act(() => {
      result.current.startDrag(before, []);
      result.current.endDrag(before, []);
    });
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.startDrag(before, []);
      result.current.endDrag(moved, []);
    });
    expect(result.current.canUndo).toBe(true);

    let restored = null as ReturnType<typeof result.current.undo>;
    act(() => {
      restored = result.current.undo(moved, []);
    });
    expect(restored?.nodes[0]?.position).toEqual({ x: 10, y: 20 });
    expect(result.current.canUndo).toBe(false);
  });

  it('coalesces rapid edits on the same field into one entry and splits on field change or pause', () => {
    const { result } = renderHook(() => useCanvasHistory());
    const s0 = [makeNode('n1', 0, 0, { url: '' })];
    const s1 = [makeNode('n1', 0, 0, { url: 'h' })];
    const s2 = [makeNode('n1', 0, 0, { url: 'ht' })];
    const s3 = [makeNode('n1', 0, 0, { url: 'https://example.com' })];

    act(() => {
      result.current.recordInputEdit('n1:url', s0, []);
      vi.advanceTimersByTime(100);
      result.current.recordInputEdit('n1:url', s1, []);
      vi.advanceTimersByTime(100);
      result.current.recordInputEdit('n1:url', s2, []);
    });

    // Different field starts a new entry.
    act(() => {
      result.current.recordInputEdit('n1:method', s3, []);
    });

    let firstUndo = null as ReturnType<typeof result.current.undo>;
    let secondUndo = null as ReturnType<typeof result.current.undo>;
    act(() => {
      firstUndo = result.current.undo(s3, []);
      secondUndo = result.current.undo(firstUndo!.nodes, []);
    });
    expect(firstUndo?.nodes[0]?.data['url']).toBe('https://example.com');
    expect(secondUndo?.nodes[0]?.data['url']).toBe('');
    expect(result.current.canUndo).toBe(false);

    // Pause longer than the coalesce window creates a separate entry.
    act(() => {
      result.current.recordInputEdit('n1:url', s0, []);
      vi.advanceTimersByTime(700);
      result.current.recordInputEdit('n1:url', s1, []);
    });
    act(() => {
      result.current.undo(s2, []);
    });
    expect(result.current.canUndo).toBe(true);
  });

  it('caps history length at MAX_CANVAS_HISTORY and strips transient drag flags', () => {
    const { result } = renderHook(() => useCanvasHistory());
    for (let i = 0; i < MAX_CANVAS_HISTORY + 10; i += 1) {
      const n: Node = { ...makeNode('n1', i, 0), dragging: true };
      act(() => result.current.pushSnapshot([n], []));
    }

    let popped = 0;
    let last: { nodes: Node[]; edges: Edge[] } | null = null;
    while (result.current.canUndo) {
      act(() => {
        last = result.current.undo([makeNode('n1', 999, 0)], []);
      });
      expect((last as { nodes: Node[]; edges: Edge[] } | null)?.nodes[0]?.dragging).toBeUndefined();
      popped += 1;
    }
    expect(popped).toBe(MAX_CANVAS_HISTORY);
    expect((last as { nodes: Node[]; edges: Edge[] } | null)?.nodes[0]?.position.x).toBe(10);
  });

  it('identifies editable keyboard targets', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const div = document.createElement('div');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');

    expect(isEditableKeyboardTarget(input)).toBe(true);
    expect(isEditableKeyboardTarget(textarea)).toBe(true);
    expect(isEditableKeyboardTarget(select)).toBe(true);
    expect(isEditableKeyboardTarget(editable)).toBe(true);
    expect(isEditableKeyboardTarget(div)).toBe(false);
    expect(isEditableKeyboardTarget(null)).toBe(false);
  });

  it('stays one object while nothing about the two buttons changes', () => {
    const { result, rerender } = renderHook(() => useCanvasHistory());
    act(() => result.current.pushSnapshot([makeNode('n1', 0, 0)], []));
    const before = result.current;
    act(() => result.current.pushSnapshot([makeNode('n1', 1, 0)], []));
    rerender();
    expect(result.current).toBe(before);
  });
});
