import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { RESERVED_NOW_REF } from '@kineticflux/shared-dto/template-expressions/date-presets';
import { Dialog } from '@/components/catalyst/dialog';
import { NodePickerList } from './NodePickerList';
import { FieldTree } from './FieldTree';
import { DefaultValueField } from './DefaultValueField';
import { ExpressionPreview } from './ExpressionPreview';
import { NowFormatPane } from './NowFormatPane';
import { buildExpression } from './buildExpression';
import { buildNowExpression, effectiveFormat, isValidPreviewZone, type NowFormatState } from './nowExpression';
import { getLoopBodyVertexIds } from '../../../loopHelpers';

interface TemplatePickerModalProps {
  open: boolean;
  onClose: () => void;
  currentNodeId: string;
  nodes: Array<{ id: string; type?: string; data: Record<string, unknown> }>;
  edges: Array<{ source: string; target: string }>;
  manifests: ReadonlyMap<string, ComponentManifestDTO>;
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
  onInsert,
  orgId,
  flowId,
}: TemplatePickerModalProps) {
  const { t } = useTranslation('template-picker');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<PathStep[]>([]);
  const [defaultValue, setDefaultValue] = useState('');
  const [nowFormat, setNowFormat] = useState<NowFormatState>({ preset: 'iso', customPattern: '', zone: '' });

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

  // Template expressions (including `{{now}}`) resolve only on vertices with
  // >=1 inbound edge — root/trigger fields pass literals through unresolved
  // (spec §14.4). Offering the "now" entry on a root vertex would steer
  // authors into inserting a token that silently never resolves, so gate it
  // on the current vertex having an inbound edge.
  const hasInboundEdge = edges.some((e) => e.target === currentNodeId);

  // Prepend the virtual "now" entry (only when it would actually resolve —
  // see hasInboundEdge above) and the virtual $loop node when the current
  // vertex is inside a loop body.
  const allPickerNodes = [
    ...(hasInboundEdge ? [{ id: RESERVED_NOW_REF, displayName: t('now_label') }] : []),
    ...(isInsideLoop ? [{ id: '$loop', displayName: t('loop_context_label') }] : []),
    ...upstreamNodes,
  ];

  const isLoopSelected = selectedNodeId === '$loop';
  const isNowSelected = selectedNodeId === RESERVED_NOW_REF;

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

  const selectedManifest = (!isLoopSelected && !isNowSelected && selectedNodeId)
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

  const nowFormatValue = effectiveFormat(nowFormat);
  const canInsert = isNowSelected
    ? nowFormatValue.length > 0 && isValidPreviewZone(nowFormat.zone)
    : selectedNodeId !== null && selectedPath.length > 0;

  function handleInsert() {
    if (!canInsert) return;
    const expr = isNowSelected
      ? buildNowExpression(nowFormatValue, nowFormat.zone)
      : buildExpression(selectedNodeId, selectedPath, defaultValue);
    onInsert(expr);
    onClose();
  }

  function handleNodeSelect(nodeId: string) {
    setSelectedNodeId(nodeId);
    setSelectedPath([]);
  }

  return (
    <Dialog open={open} onClose={onClose} size="4xl">
      {/* Custom inner layout — Dialog provides focus trap, Escape handling, and
          backdrop. We render our own header/body/footer to keep the precise
          two-pane 720×520 design. */}
      <div className="flex flex-col h-[520px] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <h2 className="text-sm font-semibold text-fg">{t('modal_title')}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cancel')}
            className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg pointer-events-auto"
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
                {/* web-25-F5: count must match the list below (allPickerNodes),
                    which includes the "now" virtual entry (only when the
                    current vertex has an inbound edge) and the $loop virtual
                    node when inside a loop (Task 10, DATE-TOKEN-1). */}
                {t('upstream_nodes_count', { count: allPickerNodes.length })}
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

          {/* Right: field tree (or the now-format chooser when "now" is selected) */}
          <div className="flex-1 flex flex-col min-w-0">
            {isNowSelected ? (
              <NowFormatPane state={nowFormat} onChange={setNowFormat} />
            ) : (
              <FieldTree
                selectedNodeId={selectedNodeId}
                manifestOutputs={manifestOutputs}
                selectedPath={selectedPath}
                onSelectPath={setSelectedPath}
                orgId={orgId}
                flowId={flowId}
                hideRefresh={isLoopSelected}
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border px-4 py-3 flex flex-col gap-3 shrink-0">
          {/* "default" is a no-op on `now` (spec §3.3) — hide the field and let
              the preview take the full row when "now" is selected. */}
          <div className={isNowSelected ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
            {!isNowSelected && <DefaultValueField value={defaultValue} onChange={setDefaultValue} />}
            <ExpressionPreview
              selectedNodeId={selectedNodeId}
              selectedPath={selectedPath}
              defaultValue={defaultValue}
              overrideExpression={isNowSelected ? buildNowExpression(nowFormatValue, nowFormat.zone) : undefined}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded px-3 py-1.5 text-[11px] border border-border text-fg hover:bg-muted pointer-events-auto"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={handleInsert}
              disabled={!canInsert}
              className="rounded px-3 py-1.5 text-[11px] bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed pointer-events-auto"
            >
              {t('insert')}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
