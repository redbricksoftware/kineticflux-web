import { useCallback, useMemo, useRef, useState } from 'react';
import type { Edge, Node } from '@xyflow/react';

export const MAX_CANVAS_HISTORY = 50;
const INPUT_COALESCE_WINDOW_MS = 600;

export interface GraphSnapshot {
  nodes: Node[];
  edges: Edge[];
}

export interface CanvasHistory {
  canUndo: boolean;
  canRedo: boolean;
  pushSnapshot: (nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>) => void;
  recordInputEdit: (key: string, beforeNodes: ReadonlyArray<Node>, beforeEdges: ReadonlyArray<Edge>) => void;
  startDrag: (nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>) => void;
  endDrag: (nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>) => void;
  /** Whether steps are being dragged with the pointer. */
  isDragging: () => boolean;
  undo: (currentNodes: ReadonlyArray<Node>, currentEdges: ReadonlyArray<Edge>) => GraphSnapshot | null;
  redo: (currentNodes: ReadonlyArray<Node>, currentEdges: ReadonlyArray<Edge>) => GraphSnapshot | null;
  clear: () => void;
}

/**
 * Returns true when focus is inside a form control or rich-text editor so
 * global Undo/Redo shortcuts defer to the control's native undo stack.
 */
export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return target.closest('[contenteditable="true"], .cm-content, .cm-editor') !== null;
}

function cloneValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

function cloneSnapshot(nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>): GraphSnapshot {
  return {
    nodes: nodes.map((node) => {
      const cloned = cloneValue(node);
      delete cloned.dragging;
      delete cloned.resizing;
      return cloned;
    }),
    edges: edges.map((edge) => cloneValue(edge)),
  };
}

function positionsChanged(before: ReadonlyArray<Node>, after: ReadonlyArray<Node>): boolean {
  if (before.length !== after.length) return true;
  const beforeById = new Map(before.map((n) => [n.id, n.position]));
  for (const node of after) {
    const prev = beforeById.get(node.id);
    if (!prev || prev.x !== node.position.x || prev.y !== node.position.y) return true;
  }
  return false;
}

function pushBounded(past: GraphSnapshot[], snapshot: GraphSnapshot): void {
  past.push(snapshot);
  if (past.length > MAX_CANVAS_HISTORY) {
    past.splice(0, past.length - MAX_CANVAS_HISTORY);
  }
}

/**
 * Stores bounded undo/redo snapshots for the flow canvas in refs with minimal
 * reactive boolean flags so graph edits avoid unnecessary re-renders.
 */
export function useCanvasHistory(): CanvasHistory {
  const pastRef = useRef<GraphSnapshot[]>([]);
  const futureRef = useRef<GraphSnapshot[]>([]);
  const coalesceRef = useRef<{ key: string; lastAt: number } | null>(null);
  const dragStartRef = useRef<GraphSnapshot | null>(null);
  const [availability, setAvailability] = useState({ canUndo: false, canRedo: false });

  const syncAvailability = useCallback(() => {
    const canUndo = pastRef.current.length > 0;
    const canRedo = futureRef.current.length > 0;
    setAvailability((prev) =>
      prev.canUndo === canUndo && prev.canRedo === canRedo ? prev : { canUndo, canRedo },
    );
  }, []);

  const pushSnapshot = useCallback(
    (nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>) => {
      pushBounded(pastRef.current, cloneSnapshot(nodes, edges));
      futureRef.current = [];
      coalesceRef.current = null;
      syncAvailability();
    },
    [syncAvailability],
  );

  const recordInputEdit = useCallback(
    (key: string, beforeNodes: ReadonlyArray<Node>, beforeEdges: ReadonlyArray<Edge>) => {
      const now = Date.now();
      const prev = coalesceRef.current;
      if (prev && prev.key === key && now - prev.lastAt < INPUT_COALESCE_WINDOW_MS) {
        prev.lastAt = now;
        return;
      }
      pushBounded(pastRef.current, cloneSnapshot(beforeNodes, beforeEdges));
      futureRef.current = [];
      coalesceRef.current = { key, lastAt: now };
      syncAvailability();
    },
    [syncAvailability],
  );

  const startDrag = useCallback((nodes: ReadonlyArray<Node>, edges: ReadonlyArray<Edge>) => {
    dragStartRef.current = cloneSnapshot(nodes, edges);
  }, []);

  const endDrag = useCallback(
    (nodes: ReadonlyArray<Node>, _edges: ReadonlyArray<Edge>) => {
      const start = dragStartRef.current;
      dragStartRef.current = null;
      if (!start || !positionsChanged(start.nodes, nodes)) return;
      pushBounded(pastRef.current, start);
      futureRef.current = [];
      coalesceRef.current = null;
      syncAvailability();
    },
    [syncAvailability],
  );

  const isDragging = useCallback(() => dragStartRef.current !== null, []);

  const undo = useCallback(
    (currentNodes: ReadonlyArray<Node>, currentEdges: ReadonlyArray<Edge>): GraphSnapshot | null => {
      const prev = pastRef.current.pop();
      if (!prev) return null;
      pushBounded(futureRef.current, cloneSnapshot(currentNodes, currentEdges));
      coalesceRef.current = null;
      syncAvailability();
      return cloneSnapshot(prev.nodes, prev.edges);
    },
    [syncAvailability],
  );

  const redo = useCallback(
    (currentNodes: ReadonlyArray<Node>, currentEdges: ReadonlyArray<Edge>): GraphSnapshot | null => {
      const next = futureRef.current.pop();
      if (!next) return null;
      pushBounded(pastRef.current, cloneSnapshot(currentNodes, currentEdges));
      coalesceRef.current = null;
      syncAvailability();
      return cloneSnapshot(next.nodes, next.edges);
    },
    [syncAvailability],
  );

  const clear = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    coalesceRef.current = null;
    dragStartRef.current = null;
    syncAvailability();
  }, [syncAvailability]);

  // One object as long as the two flags stay the same: callbacks that every step gets depend on it.
  return useMemo(
    () => ({ ...availability, pushSnapshot, recordInputEdit, startDrag, endDrag, isDragging, undo, redo, clear }),
    [availability, pushSnapshot, recordInputEdit, startDrag, endDrag, isDragging, undo, redo, clear],
  );
}
