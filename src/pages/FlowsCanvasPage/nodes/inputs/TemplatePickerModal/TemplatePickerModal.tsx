import { useEffect, useRef, useState } from 'react'; // useEffect kept for Escape key handler
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PathStep } from '@kineticflux/shared-dto/dist/template-expressions/grammar';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { NodePickerList } from './NodePickerList';
import { FieldTree } from './FieldTree';
import { DefaultValueField } from './DefaultValueField';
import { ExpressionPreview } from './ExpressionPreview';
import { buildExpression } from './buildExpression';
import { getLoopBodyVertexIds } from '../../../loopHelpers';

interface TemplatePickerModalProps {
  open: boolean;
  onClose: () => void;
  currentNodeId: string;
  nodes: Array<{ id: string; type?: string; data: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string }>;
  manifests: ReadonlyMap<string, ComponentManifestDTO>;
  caretOffset: number;
  onInsert: (expression: string) => void;
  orgId: string;
  flowId: string;
}

/** BFS from currentNodeId following edges backward to enumerate upstream node ids. */
function getUpstreamNodeIds(
  currentNodeId: string,
  edges: Array<{ source: string; target: string }>,
): string[] {
  const visited = new Set<string>();
  const queue: string[] = [currentNodeId];
  visited.add(currentNodeId);

  while (queue.length > 0) {
    const nodeId = queue.shift()!;
    for (const edge of edges) {
      if (edge.target === nodeId && !visited.has(edge.source)) {
        visited.add(edge.source);
        queue.push(edge.source);
      }
    }
  }

  visited.delete(currentNodeId);
  return Array.from(visited);
}

export function TemplatePickerModal({
  open,
  onClose,
  currentNodeId,
  nodes,
  edges,
  manifests,
  caretOffset,
  onInsert,
  orgId,
  flowId,
}: TemplatePickerModalProps) {
  const { t } = useTranslation('template-picker');
  const backdropRef = useRef<HTMLDivElement>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<PathStep[]>([]);
  const [defaultValue, setDefaultValue] = useState('');
  // caretOffset is forwarded to onInsert callers via the expression they build;
  // the modal itself just passes back the expression text and the parent splices it.
  void caretOffset;

  // Escape key closes
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  const upstreamIds = getUpstreamNodeIds(currentNodeId, edges);
  const upstreamNodes = upstreamIds
    .map((id) => {
      const node = nodes.find((n) => n.id === id);
      if (!node) return null;
      const componentId = node.data.componentId as string | undefined;
      const manifest = componentId ? manifests.get(componentId) : undefined;
      const displayName = manifest?.displayName ?? componentId ?? id;
      return { id, displayName };
    })
    .filter((n): n is { id: string; displayName: string } => n !== null);

  // Detect how many enclosing loops the current node is inside.
  const loopNestingDepth = (() => {
    let depth = 0;
    for (const node of nodes) {
      const data = node.data as Record<string, unknown>;
      if (data.componentId !== 'core.loop') continue;
      const endVertexId = typeof data.endVertexId === 'string' ? data.endVertexId : null;
      if (!endVertexId) continue;
      const bodyIds = getLoopBodyVertexIds(node.id, endVertexId, nodes, edges);
      if (bodyIds.has(currentNodeId)) depth++;
    }
    return depth;
  })();

  const isInsideLoop = loopNestingDepth > 0;

  // Prepend the virtual $loop node when the current vertex is inside a loop body.
  const allPickerNodes = isInsideLoop
    ? [{ id: '$loop', displayName: t('loop_context_label') }, ...upstreamNodes]
    : upstreamNodes;

  const isLoopSelected = selectedNodeId === '$loop';

  // Build static loop context fields for the $loop virtual node.
  const loopContextFields = (() => {
    if (!isLoopSelected) return [];
    const buildFields = (depth: number, prefix: string): Array<{ name: string; displayName: string; type: string }> => {
      const fields = [
        { name: `${prefix}item`, displayName: t('loop_context_item'), type: t('loop_context_type_any') },
        { name: `${prefix}index`, displayName: t('loop_context_index'), type: t('loop_context_type_number') },
        { name: `${prefix}total`, displayName: t('loop_context_total'), type: t('loop_context_type_number') },
        { name: `${prefix}loopVertexId`, displayName: t('loop_context_loopVertexId'), type: t('loop_context_type_string') },
      ];
      if (depth >= 2) {
        fields.push(...buildFields(depth - 1, `${prefix}parent.`));
      }
      return fields;
    };
    return buildFields(loopNestingDepth, '');
  })();

  const selectedManifest = (!isLoopSelected && selectedNodeId)
    ? (() => {
        const node = nodes.find((n) => n.id === selectedNodeId);
        const componentId = node?.data.componentId as string | undefined;
        return componentId ? manifests.get(componentId) : undefined;
      })()
    : undefined;

  const manifestOutputs = isLoopSelected
    ? loopContextFields
    : selectedManifest
      ? selectedManifest.outputs.map((o) => ({
          name: o.name,
          displayName: o.displayName ?? o.name,
          type: o.type,
        }))
      : [];

  const canInsert = selectedNodeId !== null && selectedPath.length > 0;

  function handleInsert() {
    if (!canInsert) return;
    const expr = buildExpression(selectedNodeId, selectedPath, defaultValue);
    onInsert(expr);
    onClose();
  }

  function handleNodeSelect(nodeId: string) {
    setSelectedNodeId(nodeId);
    setSelectedPath([]);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      ref={backdropRef}
      onClick={(e) => {
        if (e.target === backdropRef.current) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={t('modal_title')}
    >
      <div className="w-[720px] h-[520px] bg-card-bg rounded-lg shadow-xl border border-border flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="text-sm font-semibold text-fg">{t('modal_title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
          >
            <X size={14} />
          </button>
        </div>

        {/* Body — two panes */}
        <div className="flex flex-1 min-h-0">
          {/* Left: node picker */}
          <div className="w-52 shrink-0 border-r border-border flex flex-col">
            <div className="px-3 py-2 border-b border-border">
              <span className="text-[10px] font-medium text-muted-fg uppercase tracking-wide">
                {t('upstream_nodes_count', { count: upstreamNodes.length })}
              </span>
            </div>
            <div className="flex-1 overflow-y-auto">
              <NodePickerList
                nodes={allPickerNodes}
                selectedNodeId={selectedNodeId}
                onSelect={handleNodeSelect}
              />
            </div>
          </div>

          {/* Right: field tree */}
          <div className="flex-1 flex flex-col min-w-0">
            <FieldTree
              selectedNodeId={selectedNodeId}
              manifestOutputs={manifestOutputs}
              selectedPath={selectedPath}
              onSelectPath={setSelectedPath}
              orgId={orgId}
              flowId={flowId}
              hideRefresh={isLoopSelected}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-4 py-3 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <DefaultValueField value={defaultValue} onChange={setDefaultValue} />
            <ExpressionPreview
              selectedNodeId={selectedNodeId}
              selectedPath={selectedPath}
              defaultValue={defaultValue}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded px-3 py-1.5 text-[11px] border border-border text-fg hover:bg-muted"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={handleInsert}
              disabled={!canInsert}
              className="rounded px-3 py-1.5 text-[11px] bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {t('insert')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
