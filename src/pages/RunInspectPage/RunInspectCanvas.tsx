import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useReactFlow,
  type Node,
  type Edge,
} from '@xyflow/react';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import {
  READ_ONLY_COMPONENT_NODE_TYPE,
  type ReadOnlyComponentNodeData,
  ReadOnlyComponentNode,
} from '@/components/runSnapshot/ReadOnlyComponentNode';
import {
  LOOP_GROUP_NODE_TYPE,
  type LoopGroupNodeData,
  LoopGroupNode,
} from './LoopGroupNode';
import { useTranslatedManifests } from '@/hooks/useTranslatedManifests';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { cn } from '@/lib/utils';
import { namesOf } from './loopNames';
import { loopItemsOf, loopStatusOf } from './loopGroup';
import { VERTEX_STATUS_FROM_SERVER } from '@/api/runs/useRunEvents';
import { applyRunStyledEdges } from '@/pages/FlowsCanvasPage/runs/runStyledEdges';
import type { VertexStatus } from '@/lib/runStatus';
import { RUN_FAILURE_NAMESPACES, runFailureOf } from '@/modals/shared/runErrors';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = {
  [READ_ONLY_COMPONENT_NODE_TYPE]: ReadOnlyComponentNode,
  [LOOP_GROUP_NODE_TYPE]: LoopGroupNode,
} as const;

interface RunInspectCanvasInnerProps {
  flowSnapshot: FlowGraph;
  vertexResults: FlowRunVertexResultDTO[];
  truncated: boolean;
  capped: boolean;
  selectedVertexId?: string | null;
  onInspect: (vertexId: string) => void;
}

function RunInspectCanvasInner({ flowSnapshot, vertexResults, truncated, capped, selectedVertexId, onInspect }: RunInspectCanvasInnerProps) {
  const { t } = useTranslation(RUN_FAILURE_NAMESPACES);
  const canvasColorMode = useCanvasColorMode();
  const manifests = useTranslatedManifests();
  const { fitView } = useReactFlow();

  // Build status map from vertex results
  const vertexStatusMap = useMemo((): Map<string, VertexResultStatusENUM> => {
    const m = new Map<string, VertexResultStatusENUM>();
    for (const r of vertexResults) {
      m.set(r.vertexId, r.status);
    }
    return m;
  }, [vertexResults]);

  // Build error lookup from vertex results
  const vertexErrorMap = useMemo((): Map<string, { hasError: boolean; errorMessage?: string }> => {
    const manifestList = [...manifests.values()];
    const m = new Map<string, { hasError: boolean; errorMessage?: string }>();
    for (const r of vertexResults) {
      const isFailed =
        r.status === VertexResultStatusENUM.FAILED ||
        r.status === VertexResultStatusENUM.FAILED_HANDLED;
      if (isFailed) {
        const formatted = r.error
          ? runFailureOf({ ...r.error, details: { vertexId: r.vertexId } }, t, flowSnapshot.nodes, manifestList)?.text
          : undefined;
        m.set(r.vertexId, { hasError: true, errorMessage: formatted ?? r.error?.message });
      }
    }
    return m;
  }, [vertexResults, flowSnapshot.nodes, manifests, t]);

  /**
   * Group body vertex results by loopVertexId. Body results are vertex results
   * that have a non-null loopVertexId — these belong inside a loop body and
   * should be collapsed into a LoopGroupNode.
   */
  const loopGroupMap = useMemo((): Map<string, FlowRunVertexResultDTO[]> => {
    const m = new Map<string, FlowRunVertexResultDTO[]>();
    for (const r of vertexResults) {
      if (r.loopVertexId != null) {
        const existing = m.get(r.loopVertexId) ?? [];
        existing.push(r);
        m.set(r.loopVertexId, existing);
      }
    }
    return m;
  }, [vertexResults]);

  /** Set of vertex IDs to exclude from the flat node list (loop body vertices). */
  const collapsedVertexIds = useMemo((): Set<string> => {
    const s = new Set<string>();
    for (const results of loopGroupMap.values()) {
      for (const r of results) {
        s.add(r.vertexId);
      }
    }
    return s;
  }, [loopGroupMap]);

  // Build flat nodes (excluding loop body vertices and the loops themselves) + LoopGroupNode entries
  const nodes = useMemo((): Node[] => {
    const flatNodes: Node[] = (flowSnapshot.nodes ?? [])
      .filter((n) => !collapsedVertexIds.has(n.id) && !loopGroupMap.has(n.id))
      .map((n) => {
        const errData = vertexErrorMap.get(n.id);
        return {
          ...n,
          type: READ_ONLY_COMPONENT_NODE_TYPE,
          data: {
            ...(n.data as ReadOnlyComponentNodeData),
            statusOverlay: vertexStatusMap.get(n.id),
            hasError: errData?.hasError ?? false,
            errorMessage: errData?.errorMessage,
            onInspect,
          } satisfies ReadOnlyComponentNodeData,
          draggable: false,
          selectable: false,
          connectable: false,
        };
      });

    // Create one LoopGroupNode per loopVertexId that has body results
    const loopGroupNodes: Node[] = [];
    const loopNames = namesOf(flowSnapshot.nodes ?? [], loopGroupMap.keys(), manifests);
    for (const [loopVertexId, bodyResults] of loopGroupMap.entries()) {
      // Find the loop vertex node in the snapshot to get its position + displayName
      const loopSnapshotNode = (flowSnapshot.nodes ?? []).find((n) => n.id === loopVertexId);
      if (!loopSnapshotNode) continue;

      const displayName = loopNames.get(loopVertexId) ?? loopVertexId;

      const { status, failedCount } = loopStatusOf(bodyResults, vertexResults.filter((r) => r.vertexId === loopVertexId), capped);
      const loopGroupData: LoopGroupNodeData = {
        loopVertexId,
        step: loopSnapshotNode.data as ReadOnlyComponentNodeData,
        displayName,
        iterationCount: loopItemsOf(bodyResults).total,
        failedCount,
        aggregateStatus: status,
        onInspect,
      };

      // With the id of the step, so that its edges lead to the card (web-064-03).
      loopGroupNodes.push({
        id: loopVertexId,
        type: LOOP_GROUP_NODE_TYPE,
        position: loopSnapshotNode.position,
        data: loopGroupData as unknown as Record<string, unknown>,
        draggable: false,
        selectable: false,
        connectable: false,
      });
    }

    return [...flatNodes, ...loopGroupNodes];
  }, [flowSnapshot.nodes, vertexStatusMap, vertexErrorMap, onInspect, vertexResults, capped, loopGroupMap, collapsedVertexIds, manifests]);

  const edges = useMemo((): Edge[] => {
    const all = flowSnapshot.edges ?? [];
    // A loop in another loop has a card of its own, although it is a step of the outer one.
    const isShown = (id: string) => loopGroupMap.has(id) || !collapsedVertexIds.has(id);
    const shown = all.filter((e) => isShown(e.source) && isShown(e.target));
    // Between the two loops there can be steps that are in no card. Then a line of our own says what is in what (web-916-06).
    for (const inner of loopGroupMap.keys()) {
      const outers = new Set(vertexResults.flatMap((r) => (r.vertexId === inner && r.loopVertexId != null ? [r.loopVertexId] : [])));
      for (const outer of outers) {
        if (shown.some((e) => e.source === outer && e.target === inner)) continue;
        const targetHandle = all.find((e) => e.target === inner)?.targetHandle;
        shown.push({ id: `loop:${outer}:${inner}`, source: outer, target: inner, sourceHandle: 'item', targetHandle });
      }
    }
    // The snapshot can have the colours of the run that was on the canvas when the flow was saved. Here they are those of this run.
    const statusOf = new Map([...vertexStatusMap].flatMap(([id, status]): [string, VertexStatus][] => {
      const shownStatus = VERTEX_STATUS_FROM_SERVER[status];
      return shownStatus ? [[id, shownStatus]] : [];
    }));
    return applyRunStyledEdges(shown, statusOf);
  }, [flowSnapshot.edges, collapsedVertexIds, loopGroupMap, vertexResults, vertexStatusMap]);

  // web-29-F1: xyflow types OnInit as `(instance) => void` — the return value
  // is discarded, so the cleanup closure pattern doesn't work. Move the timer
  // into a real useEffect so React's cleanup fires on unmount.
  // fitView is stable after the xyflow provider initializes; include it in deps
  // so the linter is satisfied, but the effect only fires once on mount because
  // fitView's identity does not change.
  const fitViewRef = useRef(fitView);
  useEffect(() => {
    fitViewRef.current = fitView;
  });

  useEffect(() => {
    const timerId = setTimeout(() => fitViewRef.current({ padding: '8%', duration: 300 }), 50);
    return () => clearTimeout(timerId);
  }, []);

  const hasHandledSelectionRef = useRef(false);
  useEffect(() => {
    if (!hasHandledSelectionRef.current) {
      hasHandledSelectionRef.current = true;
      if (!selectedVertexId) return;
    }
    const rafId = requestAnimationFrame(() => {
      if (selectedVertexId) {
        void fitViewRef.current({ nodes: [{ id: selectedVertexId }], padding: 0.35, maxZoom: 1.1, duration: 300 });
      } else {
        void fitViewRef.current({ padding: '8%', duration: 300 });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [selectedVertexId]);

  const onInit = useCallback(() => {
    // no-op: fitView is handled by the useEffect above
  }, []);

  return (
    <div className="relative h-full w-full">
      {truncated && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-700 shadow-sm dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          {t('inspect.truncatedBanner')}
        </div>
      )}

      <ReactFlow
        forceColorMode={canvasColorMode}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        elementsSelectable={false}
        nodesConnectable={false}
        panOnScroll={false}
        zoomOnScroll={true}
        fitView
        onInit={onInit}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={(n) => {
            // LoopGroupNode color based on aggregateStatus
            if (n.type === LOOP_GROUP_NODE_TYPE) {
              const data = n.data as unknown as LoopGroupNodeData;
              if (data.aggregateStatus === 'passed') return '#10b981';
              if (data.aggregateStatus === 'failed') return '#ef4444';
              if (data.aggregateStatus === 'incomplete') return '#fbbf24';
              return '#71717a';
            }
            const data = n.data as ReadOnlyComponentNodeData;
            const status = data.statusOverlay;
            if (!status) return '#a1a1aa';
            const colorMap: Partial<Record<VertexResultStatusENUM, string>> = {
              [VertexResultStatusENUM.BUILT]:          '#10b981',
              [VertexResultStatusENUM.CACHED]:         '#60a5fa',
              [VertexResultStatusENUM.FAILED]:         '#ef4444',
              [VertexResultStatusENUM.FAILED_HANDLED]: '#ef4444',
              [VertexResultStatusENUM.CANCELLED]:      '#71717a',
              [VertexResultStatusENUM.SKIPPED]:        '#d4d4d8',
            };
            return colorMap[status] ?? '#a1a1aa';
          }}
          className={cn('rounded-md border border-border')}
        />
      </ReactFlow>
    </div>
  );
}

interface RunInspectCanvasProps {
  flowSnapshot: FlowGraph;
  vertexResults: FlowRunVertexResultDTO[];
  truncated: boolean;
  capped: boolean;
  selectedVertexId?: string | null;
  onInspect: (vertexId: string) => void;
}

export function RunInspectCanvas(props: RunInspectCanvasProps) {
  return (
    <ReactFlowProvider>
      <RunInspectCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
