import { Component, useId, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Background, Controls, Handle, Position, ReactFlow, ReactFlowProvider, type Edge, type Node, type NodeProps } from '@xyflow/react';
import type { FlowEdge, FlowGraph, FlowNode } from '@kineticflux/shared-dto/runs/flow.entity';
import type { TemplateScanFinding } from '@kineticflux/shared-dto/templates/templateScanVerdict';
import { Badge, Banner } from '@/components/ui';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { showHiddenCharacters } from '@/lib/hiddenCharacters';
import { reportError } from '@/lib/reportError';
import { cn } from '@/lib/utils';

type Change = 'added' | 'changed' | null;

const componentOf = (node: FlowNode) => showHiddenCharacters(typeof node.data?.componentId === 'string' ? node.data.componentId : node.id);

/** Of `item` against what the catalog serves now. Both come from jsonb, which orders the keys. */
function changeOf<T extends { id: string }>(item: T, before: readonly T[] | undefined): Change {
  if (!before) return null;
  const old = before.find(({ id }) => id === item.id);
  if (!old) return 'added';
  return JSON.stringify(old) === JSON.stringify(item) ? null : 'changed';
}

/** One handle on each side: with those of the component, an edge to one that is not drawn would not be drawn either. */
function ReviewNode({ data }: NodeProps<Node<{ label: string; found: boolean }>>) {
  return (
    <div className={cn('max-w-56 rounded-md border-2 bg-card-bg px-3 py-2 text-xs text-fg shadow-sm', data.found ? 'border-red-500' : 'border-border')}>
      <Handle type="target" position={Position.Left} />
      <div className="truncate font-medium">{data.label}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

// Module scope: a new object on each render would mount every node again.
const nodeTypes = { review: ReviewNode } as const;

function ChangeBadge({ change }: { change: Change }) {
  const { t } = useTranslation('admin');
  if (!change) return null;
  return <Badge color={change === 'added' ? 'emerald' : 'amber'}>{t(`communityReview.change.${change}`)}</Badge>;
}

function Raw({ value }: { value: unknown }) {
  const text = useMemo(() => showHiddenCharacters(JSON.stringify(value, null, 2)), [value]);
  return (
    <pre className="mt-1 max-h-96 overflow-auto rounded border border-border bg-muted p-2 text-xs whitespace-pre-wrap break-all">
      {text}
    </pre>
  );
}

/** React Flow throws on a graph that it cannot place. The list below the picture still shows all of it. */
class PictureBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    reportError({ id: 'communityReview.picture', boundary: 'render', error, toast: false });
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * A graph with everything that is in it: the picture for the overview, and below it
 * each step and connection as stored, since a picture has no room for what they hold.
 */
export function TemplateGraphView({ title, graph, before, findings = [] }: {
  title: string;
  graph: FlowGraph;
  /** What the catalog serves now, to mark what is new or different. */
  before?: FlowGraph;
  findings?: readonly TemplateScanFinding[];
}) {
  const { t } = useTranslation('admin');
  const headingId = useId();
  const colorMode = useCanvasColorMode();
  const nodes = useMemo(
    () =>
      graph.nodes.map((n): Node => ({
        ...n,
        type: 'review',
        data: { label: componentOf(n), found: findings.some((f) => f.nodeId === n.id) },
      })),
    [graph.nodes, findings],
  );
  const edges = useMemo(
    () => graph.edges.map((e): Edge => ({ ...e, type: undefined, style: undefined, sourceHandle: null, targetHandle: null })),
    [graph.edges],
  );
  const removed = before
    ? [
        ...before.nodes.filter((n) => !graph.nodes.some(({ id }) => id === n.id)).map((n) => `${componentOf(n)} (${showHiddenCharacters(n.id)})`),
        ...before.edges.filter((e) => !graph.edges.some(({ id }) => id === e.id)).map(describeEdge),
      ]
    : [];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 wrap-anywhere">
      <h2 id={headingId} className="text-base font-semibold">{title}</h2>
      <PictureBoundary fallback={<Banner intent="warning">{t('communityReview.noPicture')}</Banner>}>
        <div className="h-96 w-full overflow-hidden rounded-md border border-border">
          <ReactFlowProvider>
            <ReactFlow
              forceColorMode={colorMode}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable={false}
              deleteKeyCode={null}
              fitView
            >
              <Background />
              <Controls showInteractive={false} />
            </ReactFlow>
          </ReactFlowProvider>
        </div>
      </PictureBoundary>

      {removed.length > 0 && (
        <div className="text-sm">
          <h3 className="font-medium">{t('communityReview.removed')}</h3>
          <ul className="list-disc pl-5">{removed.map((name) => <li key={name}>{name}</li>)}</ul>
        </div>
      )}

      <h3 className="text-sm font-medium">{t('communityReview.steps', { total: graph.nodes.length })}</h3>
      <ul className="flex flex-col gap-3">
        {graph.nodes.map((n) => (
          <li key={n.id} className="text-sm">
            <span className="font-medium">{componentOf(n)}</span> <span className="font-mono text-xs text-muted-fg">{showHiddenCharacters(n.id)}</span>{' '}
            <ChangeBadge change={changeOf(n, before?.nodes)} />
            {findings.filter((f) => f.nodeId === n.id).map((f, i) => (
              <div key={i} className="text-xs text-destructive">
                <span className="font-mono">{f.code}</span>: {showHiddenCharacters(f.detail)}
              </div>
            ))}
            <Raw value={n} />
          </li>
        ))}
      </ul>

      <h3 className="text-sm font-medium">{t('communityReview.connections', { total: graph.edges.length })}</h3>
      <ul className="flex flex-col gap-3">
        {graph.edges.map((e) => (
          <li key={e.id} className="text-sm">
            {describeEdge(e)} <ChangeBadge change={changeOf(e, before?.edges)} />
            <Raw value={e} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function describeEdge(e: FlowEdge): string {
  const end = (id: string, handle?: string | null) => (handle ? `${id}.${handle}` : id);
  return showHiddenCharacters(`${end(e.source, e.sourceHandle)} → ${end(e.target, e.targetHandle)}`);
}
