import type { NodeProps } from '@xyflow/react';
import { Handle, Position } from '@xyflow/react';
import { AlertTriangle, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { useTranslatedManifest } from '@/pages/FlowsCanvasPage/Palette/useTranslatedManifests';
import { STATUS_BORDER } from '@/lib/runStatus';
import { usePipelineRunContext } from './PipelineRunContext';

export interface MiniCanvasNodeData extends ComponentNodeData {
  onSelect?: (vertexId: string) => void;
}

export const MINI_CANVAS_NODE_TYPE = 'miniCanvasNode';

function ComponentIcon() {
  return <Plug size={14} aria-hidden />;
}

function UnknownNodeFallback({ id }: { id: string }) {
  const { t } = useTranslation('assist');
  return (
    <div
      role="alert"
      className="rounded-md border-2 border-red-500 bg-card-bg p-2 text-xs text-red-600 dark:text-red-400"
    >
      <div className="font-semibold">{t('pipeline.node.unknown')}</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

/**
 * Read-only mini-canvas node renderer. Reads vertex status from
 * PipelineRunContext and applies the shared STATUS_BORDER map. Click
 * delegates to data.onSelect so the container can open the inspector.
 *
 * Failed vertices show a small ⚠ glyph plus a localized tooltip. Borders
 * fall back to 'pending' when no event has arrived for the vertex yet.
 */
export function MiniCanvasNode({ id, data }: NodeProps & { data: MiniCanvasNodeData }) {
  const { t } = useTranslation('assist');
  const manifest = useTranslatedManifest(data.componentId);
  const { vertexStatus } = usePipelineRunContext();
  const status = vertexStatus.get(id) ?? 'pending';
  const isFailed = status === 'failed' || status === 'failed-handled';

  if (!manifest) return <UnknownNodeFallback id={data.componentId} />;

  const handleClick = () => {
    data.onSelect?.(id);
  };

  return (
    <div
      data-vertex-id={id}
      data-status={status}
      data-testid={`mini-canvas-node-${id}`}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
      role="button"
      tabIndex={0}
      title={isFailed ? t('pipeline.node.failedTooltip') : manifest.displayName}
      className={[
        'relative w-44 rounded-md border-2 bg-card-bg shadow-sm overflow-hidden cursor-pointer',
        'hover:ring-2 hover:ring-indigo-200 dark:hover:ring-indigo-800',
        STATUS_BORDER[status],
      ].join(' ')}
    >
      <Handle type="target" position={Position.Top} style={{ opacity: 0.6 }} />
      <Handle type="source" position={Position.Bottom} style={{ opacity: 0.6 }} />

      {isFailed && (
        <span
          aria-label={t('pipeline.node.failedTooltip')}
          className="absolute right-1 top-1 text-red-600 dark:text-red-400"
        >
          <AlertTriangle size={12} />
        </span>
      )}

      <header className="flex h-8 items-center gap-2 border-b border-border bg-linear-to-r from-blue-50 to-card-bg px-2 dark:from-[#1E2A3A] dark:to-card-bg">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-card-bg text-muted-fg">
          <ComponentIcon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[11px] font-semibold leading-tight text-fg">
            {manifest.displayName}
          </div>
          <div className="text-[9px] leading-tight text-muted-fg">
            {manifest.category.toLowerCase()}
          </div>
        </div>
      </header>
    </div>
  );
}
