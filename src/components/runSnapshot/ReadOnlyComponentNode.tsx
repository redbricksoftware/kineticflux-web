import type { NodeProps } from '@xyflow/react';
import { Handle, Position } from '@xyflow/react';
import { AlertTriangle, Eye, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { useTranslatedManifest } from '@/hooks/useTranslatedManifests';
import { cn } from '@/lib/utils';
import { deriveLlmTierBadge } from '@/lib/tierBadge';
import { TierBadge } from '@/components/common/TierBadge';

/**
 * Status → Tailwind border classes for the snapshot viewer's status overlay.
 * Mirrors the live-run STATUS_BORDER convention in ComponentNode.tsx.
 */
const SNAPSHOT_STATUS_BORDER: Record<VertexResultStatusENUM, string> = {
  [VertexResultStatusENUM.BUILT]:          'border-emerald-500',
  [VertexResultStatusENUM.CACHED]:         'border-blue-400',
  [VertexResultStatusENUM.FAILED]:         'border-red-500',
  [VertexResultStatusENUM.FAILED_HANDLED]: 'border-red-500',
  [VertexResultStatusENUM.CANCELLED]:      'border-zinc-500',
  [VertexResultStatusENUM.SKIPPED]:        'border-zinc-300 border-dashed',
  [VertexResultStatusENUM.BUILDING]:       'border-yellow-400',
  [VertexResultStatusENUM.PENDING]:        'border-zinc-300',
  [VertexResultStatusENUM.TIMED_OUT]:      'border-orange-500',
};

/**
 * Statuses for which an inspector affordance is shown when `onInspect` is
 * provided. These are the statuses where vertex output or error data was
 * captured by the runner.
 */
const INSPECTABLE_STATUSES: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.BUILT,
  VertexResultStatusENUM.CACHED,
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
]);

function ComponentIcon() {
  return <Plug size={14} />;
}

function UnknownNodeFallback({ id }: { id: string }) {
  const { t } = useTranslation('flows');
  return (
    <div
      className="rounded-md border-2 border-red-500 bg-card-bg p-2 text-xs text-red-600 dark:text-red-400"
      role="alert"
    >
      <div className="font-semibold">{t('canvas.flowPreview.unknownComponent')}</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

export interface ReadOnlyComponentNodeData extends ComponentNodeData {
  /**
   * When set, overrides the node border with a snapshot-status color.
   * Passed by RunInspectCanvas; Assist preview passes undefined so no overlay.
   */
  statusOverlay?: VertexResultStatusENUM;
  /**
   * When true, shows a small green dot indicating output data is available.
   * Phase 2 detail — passed through but not yet fully wired in Phase 1.
   */
  outputAvailable?: boolean;
  /**
   * When true, shows a red error badge in the top-right corner of the node.
   * Clicking the badge calls `onInspect(vertexId)`.
   */
  hasError?: boolean;
  /**
   * Human-readable error message shown as a tooltip on the error badge.
   */
  errorMessage?: string;
  /**
   * Called when the user clicks the eye-icon or error-badge affordance.
   * Receives the vertex id so the parent can open the inspector panel.
   * When omitted, no inspect affordance is rendered.
   */
  onInspect?: (vertexId: string) => void;
}

export const READ_ONLY_COMPONENT_NODE_TYPE = 'readOnlyComponentNode';

/**
 * Read-only node renderer for the snapshot canvas and Assist flow preview.
 *
 * - No input form — shows the component's display name and category only.
 * - Optional `statusOverlay` prop controls border color per vertex terminal status.
 * - Optional `outputAvailable` dot in top-right corner (Phase 2).
 * - Optional eye-icon button in the header opens the inspector panel (when
 *   `onInspect` is provided AND the status is one of the INSPECTABLE_STATUSES).
 * - Optional red error badge in the top-right corner for failed vertices
 *   (when `hasError` is true); clicking it also calls `onInspect`.
 * - Handles rendered for visual fidelity; not interactive (parent canvas disables connect).
 */
export function ReadOnlyComponentNode({
  id,
  data,
}: NodeProps & { data: ReadOnlyComponentNodeData }) {
  const { t } = useTranslation('flows');
  const componentId = data.componentId;
  const manifest = useTranslatedManifest(componentId);
  const { statusOverlay, outputAvailable } = data;

  if (!manifest) return <UnknownNodeFallback id={componentId} />;

  const tierBadge = deriveLlmTierBadge(manifest.name, data as unknown as Record<string, unknown>);

  const borderClass = statusOverlay
    ? SNAPSHOT_STATUS_BORDER[statusOverlay]
    : 'border-zinc-200 dark:border-zinc-700';

  const errorBadgeVisible = Boolean(data.hasError);
  // When the error badge is visible it doubles as the inspect affordance,
  // so we suppress the eye icon to avoid the two overlapping at top-right.
  const isInspectable =
    statusOverlay !== undefined &&
    INSPECTABLE_STATUSES.has(statusOverlay) &&
    Boolean(data.onInspect) &&
    !errorBadgeVisible;
  const handleInspect = () => data.onInspect?.(id);

  return (
    <div
      data-vertex-id={id}
      data-status={statusOverlay ?? 'none'}
      className={cn(
        'relative rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-56',
        borderClass,
      )}
    >
      {/* Input handles — one per wirable input for visual fidelity */}
      {manifest.inputs
        .filter((i) => !('advanced' in i && i.advanced) && !('noHandle' in i && (i as { noHandle?: boolean }).noHandle))
        .map((input) => (
          <Handle
            key={input.name}
            id={input.name}
            type="target"
            position={Position.Left}
            style={{ opacity: 0.6 }}
          />
        ))}

      {/* Output handle */}
      {manifest.outputs.length > 0 && (
        <Handle
          id={manifest.outputs[0]!.name}
          type="source"
          position={Position.Right}
          style={{ opacity: 0.6 }}
        />
      )}

      {/* Output available dot — shown when no error badge (error badge takes the same slot) */}
      {outputAvailable && !errorBadgeVisible && (
        <span
          aria-label={t('canvas.flowPreview.outputAvailable')}
          className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500"
        />
      )}

      {/* Error badge — absolute top-right; clicking opens the inspector.
          pointer-events-auto re-enables clicks: ReactFlow sets pointer-events:
          none on non-selectable nodes, which would otherwise inherit down. */}
      {errorBadgeVisible && (
        <button
          type="button"
          aria-label={t('canvas.flowPreview.errorBadge')}
          title={data.errorMessage ?? t('canvas.flowPreview.errorBadgeFallback')}
          onClick={(e) => { e.stopPropagation(); handleInspect(); }}
          className="pointer-events-auto absolute right-1.5 top-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-600"
        >
          <AlertTriangle size={10} />
        </button>
      )}

      <header className="flex h-9 items-center gap-2 border-b border-border bg-linear-to-r from-blue-50 to-card-bg px-2.5 py-1.5 dark:from-[#1E2A3A] dark:to-card-bg">
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-card-bg text-muted-fg">
          <ComponentIcon />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold leading-tight text-fg">
            {manifest.displayName}
          </div>
          <div className="text-[10px] leading-tight text-muted-fg">
            {manifest.category.toLowerCase()}
          </div>
        </div>

        {tierBadge && (
          <TierBadge tier={tierBadge.tier} versionPin={tierBadge.versionPin} className="shrink-0" />
        )}

        {/* Eye icon — opens the inspector panel for inspectable statuses.
            pointer-events-auto: see error-badge note above. */}
        {isInspectable && (
          <button
            type="button"
            aria-label={t('canvas.flowPreview.inspect')}
            onClick={(e) => { e.stopPropagation(); handleInspect(); }}
            className="pointer-events-auto shrink-0 rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
          >
            <Eye size={12} />
          </button>
        )}
      </header>

      {/* Status label strip for failed/failed-handled */}
      {(statusOverlay === VertexResultStatusENUM.FAILED ||
        statusOverlay === VertexResultStatusENUM.FAILED_HANDLED) && (
        <div className="bg-red-50 px-2.5 py-1 text-[10px] font-medium text-red-600 dark:bg-red-950/30 dark:text-red-400">
          {statusOverlay === VertexResultStatusENUM.FAILED_HANDLED ? t('canvas.flowPreview.statusHandledError') : t('canvas.flowPreview.statusFailed')}
        </div>
      )}
    </div>
  );
}
