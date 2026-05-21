import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  MiniMap,
  useReactFlow,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRunVertexResult.enum';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/dist/runs/flowRunVertexResult.dto';
import {
  READ_ONLY_COMPONENT_NODE_TYPE,
  type ReadOnlyComponentNodeData,
  ReadOnlyComponentNode,
} from '@/components/runSnapshot/ReadOnlyComponentNode';
import { cn } from '@/lib/utils';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [READ_ONLY_COMPONENT_NODE_TYPE]: ReadOnlyComponentNode } as const;

interface RunInspectCanvasInnerProps {
  flowSnapshot: FlowGraph;
  vertexResults: FlowRunVertexResultDTO[];
  truncated: boolean;
  onInspect: (vertexId: string) => void;
}

function RunInspectCanvasInner({ flowSnapshot, vertexResults, truncated, onInspect }: RunInspectCanvasInnerProps) {
  const { t } = useTranslation('runs');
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
    const m = new Map<string, { hasError: boolean; errorMessage?: string }>();
    for (const r of vertexResults) {
      const isFailed =
        r.status === VertexResultStatusENUM.FAILED ||
        r.status === VertexResultStatusENUM.FAILED_HANDLED;
      if (isFailed) {
        m.set(r.vertexId, { hasError: true, errorMessage: r.error?.message });
      }
    }
    return m;
  }, [vertexResults]);

  // Inject statusOverlay, error info, and onInspect into node data
  const nodes = useMemo((): Node[] => {
    return (flowSnapshot.nodes ?? []).map((n) => {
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
        // All nodes are read-only
        draggable: false,
        selectable: false,
        connectable: false,
      };
    });
  }, [flowSnapshot.nodes, vertexStatusMap, vertexErrorMap, onInspect]);

  const edges = useMemo((): Edge[] => {
    return (flowSnapshot.edges ?? []).map((e) => ({
      ...e,
      // Edges are not interactive in snapshot view
    }));
  }, [flowSnapshot.edges]);

  // Fit view on first render
  const onInit = useCallback(() => {
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 50);
  }, [fitView]);

  return (
    <div className="relative h-full w-full">
      {truncated && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-700 shadow-sm dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
          {t('inspect.truncatedBanner')}
        </div>
      )}

      <ReactFlow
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
        <MiniMap
          nodeColor={(n) => {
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
  onInspect: (vertexId: string) => void;
}

export function RunInspectCanvas(props: RunInspectCanvasProps) {
  return (
    <ReactFlowProvider>
      <RunInspectCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
