import type { NodeProps } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { Repeat } from 'lucide-react';
import { ReadOnlyHandles } from '@/components/runSnapshot/ReadOnlyHandles';
import { useTranslatedManifest } from '@/hooks/useTranslatedManifests';
import { cn } from '@/lib/utils';
import type { LoopStatus } from './loopGroup';

export const LOOP_GROUP_NODE_TYPE = 'loopGroupNode';

export interface LoopGroupNodeData {
  loopVertexId: string;
  /** The loop step as it is in the graph: the card stands in its place, with its edges. */
  step: { componentId: string };
  displayName: string;
  iterationCount: number;
  failedCount: number;
  aggregateStatus: LoopStatus;
  onInspect: (loopVertexId: string) => void;
}

const STATUS_BORDER: Record<LoopStatus, string> = {
  passed: 'border-emerald-500',
  failed: 'border-red-500',
  cancelled: 'border-zinc-500',
  incomplete: 'border-amber-400',
};

const STATUS_HEADER_BG: Record<LoopStatus, string> = {
  passed: 'from-emerald-50 dark:from-emerald-950/30',
  failed: 'from-red-50 dark:from-red-950/30',
  cancelled: 'from-zinc-100 dark:from-zinc-800/30',
  incomplete: 'from-amber-50 dark:from-amber-950/30',
};

const STATUS_ICON_COLOR: Record<LoopStatus, string> = {
  passed: 'text-emerald-600 dark:text-emerald-400',
  failed: 'text-red-500 dark:text-red-400',
  cancelled: 'text-zinc-500 dark:text-zinc-400',
  incomplete: 'text-amber-600 dark:text-amber-400',
};

function StatusLabel({ data }: { data: LoopGroupNodeData }) {
  const { t } = useTranslation('runs');
  const text = {
    passed: () => t('inspect.loopGroup.allPassed'),
    failed: () => (data.failedCount > 0 ? t('inspect.loopGroup.someFailed', { count: data.failedCount }) : t('inspect.loopGroup.failed')),
    cancelled: () => t('inspect.loopGroup.cancelled'),
    incomplete: () => t('inspect.loopGroup.incomplete'),
  }[data.aggregateStatus]();
  return <span className={STATUS_ICON_COLOR[data.aggregateStatus]}>{text}</span>;
}

/**
 * A collapsed loop group node for RunInspectCanvas. Represents all body
 * vertices for a loop as a single card, in place of the loop step. Clicking the card opens the
 * LoopIterationDrawer via `onInspect`.
 *
 * pointer-events-auto is required on interactive children because ReactFlow
 * sets pointer-events:none on non-selectable nodes.
 */
export function LoopGroupNode({ data }: NodeProps & { data: LoopGroupNodeData }) {
  const { t } = useTranslation('runs');
  const manifest = useTranslatedManifest(data.step.componentId);

  const handleClick = () => {
    data.onInspect(data.loopVertexId);
  };

  return (
    <>
    {manifest && <ReadOnlyHandles manifest={manifest} data={data.step} />}
    {/* eslint-disable-next-line no-restricted-syntax -- xyflow graph node visual: must stay raw to preserve pointer-events-auto, ring focus, and ReactFlow node-renderer contract */}
    <button
      type="button"
      onClick={handleClick}
      title={t('inspect.loopGroup.clickToInspect')}
      aria-label={`${data.displayName} — ${t('inspect.loopGroup.clickToInspect')}`}
      className={cn(
        'pointer-events-auto relative rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-56 text-left cursor-pointer hover:shadow-md transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400',
        STATUS_BORDER[data.aggregateStatus],
      )}
    >
      <header
        className={cn(
          'flex h-9 items-center gap-2 border-b border-border bg-linear-to-r to-card-bg px-2.5 py-1.5 dark:to-card-bg',
          STATUS_HEADER_BG[data.aggregateStatus],
        )}
      >
        <span
          className={cn(
            'flex h-5 w-5 shrink-0 items-center justify-center rounded bg-card-bg',
            STATUS_ICON_COLOR[data.aggregateStatus],
          )}
        >
          <Repeat size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold leading-tight text-fg">
            {data.displayName}
          </div>
          <div className="text-[10px] leading-tight text-muted-fg">
            {t('inspect.loopGroup.iterations', { count: data.iterationCount })}
          </div>
        </div>
      </header>

      <div className="px-2.5 py-1.5 text-[11px] font-medium">
        <StatusLabel data={data} />
      </div>

      <div className="border-t border-border bg-muted/40 px-2.5 py-1 text-[10px] text-muted-fg">
        {t('inspect.loopGroup.clickToInspect')}
      </div>
    </button>
    </>
  );
}
