import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Copy, ChevronDown, ChevronRight } from 'lucide-react';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRunVertexResult.enum';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/dist/runs/flowRunVertexResult.dto';
import { useVertexInput } from '@/api/runs/useVertexInput';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { cn } from '@/lib/utils';
import type { VertexStatus } from '@/pages/FlowsCanvasPage/runs/runStatus';
import { formatUsdMicros } from '@/lib/formatUsdMicros';
import { ArtifactsTab } from './ArtifactsTab';
import { StepsTab } from './StepsTab';

const SHOW_IO: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.BUILT,
  VertexResultStatusENUM.CACHED,
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
]);

interface Props {
  orgId: string;
  flowRunId: string;
  vertexResult: FlowRunVertexResultDTO;
  displayName: string;
  onClose: () => void;
  /** Total cost for the whole run sourced from FlowRun.totalCostMicros (string-serialized bigint). */
  totalCostMicros?: string | null;
}

function JsonView({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <div className="group relative">
      <pre className="max-h-72 overflow-auto rounded bg-muted/40 p-2 font-mono text-[11px] leading-tight">
        {text}
      </pre>
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(text)}
        aria-label="Copy"
        className="absolute right-1 top-1 rounded p-1 text-muted-fg opacity-0 transition group-hover:opacity-100 hover:bg-muted hover:text-fg"
      >
        <Copy size={12} />
      </button>
    </div>
  );
}

function Section({
  title,
  defaultOpen,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  return (
    <section aria-label={title} className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-fg hover:bg-muted/40"
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        {title}
      </button>
      {open && <div className="px-3 pb-2">{children}</div>}
    </section>
  );
}

type TabId = 'details' | 'steps' | 'artifacts';

export function RunSnapshotInspectorPanel({
  orgId,
  flowRunId,
  vertexResult,
  displayName,
  onClose,
  totalCostMicros,
}: Props) {
  const { t } = useTranslation('runs');
  const showIO = SHOW_IO.has(vertexResult.status);
  const [activeTab, setActiveTab] = useState<TabId>('details');

  // Cast VertexResultStatusENUM → VertexStatus for re-fetch keying.
  // The string values align: BUILT→'built', FAILED→'failed', etc. via lowercasing
  // but the hooks accept VertexStatus which is lowercase. Using unknown cast because
  // the enum values are uppercase ('BUILT') while VertexStatus is lowercase ('built').
  // The hooks use the status value purely for query key cache invalidation, so the
  // mismatch in casing is harmless — a new vertexResult always triggers a fresh fetch.
  const statusKey = vertexResult.status as unknown as VertexStatus | undefined;

  const inputQ = useVertexInput({
    orgId,
    flowRunId,
    vertexId: vertexResult.vertexId,
    status: statusKey,
    enabled: showIO,
  });

  const outputQ = useVertexOutput({
    orgId,
    flowRunId,
    vertexId: vertexResult.vertexId,
    status: statusKey,
    enabled: showIO,
  });

  return (
    <aside
      role="complementary"
      aria-label={t('snapshotInspector.title', { name: displayName })}
      className="absolute right-0 top-0 z-20 flex h-full w-[480px] flex-col border-l border-border bg-card-bg shadow-xl"
    >
      <header className="flex items-start justify-between border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-fg">{displayName}</h2>
          <p className="font-mono text-[10px] text-muted-fg">
            {vertexResult.vertexId} · {vertexResult.status}
            {vertexResult.durationMs !== null && vertexResult.durationMs !== undefined
              ? ` · ${vertexResult.durationMs}ms`
              : ''}
          </p>
          {totalCostMicros !== null && totalCostMicros !== undefined && (
            <p data-testid="run-total-cost" className="mt-0.5 text-[10px] text-muted-fg">
              <strong className="font-medium text-fg">
                {t('snapshotInspector.header.totalCost')}:
              </strong>{' '}
              {formatUsdMicros(totalCostMicros)}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label={t('snapshotInspector.close')}
          onClick={onClose}
          className="ml-2 shrink-0 text-muted-fg hover:text-fg"
        >
          <X size={14} />
        </button>
      </header>

      {/* Tab bar */}
      <nav
        aria-label={t('snapshotInspector.tabNav', 'Vertex tabs')}
        className="flex border-b border-border"
      >
        {(['details', 'steps', 'artifacts'] as TabId[]).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium',
              activeTab === tab
                ? 'border-b-2 border-primary text-fg'
                : 'text-muted-fg hover:text-fg',
            )}
          >
            {tab === 'details'
              ? t('snapshotInspector.tab.details', 'Details')
              : tab === 'steps'
                ? t('steps.tab.label')
                : t('artifacts.tab.label')}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto">
        {/* Artifacts tab */}
        {activeTab === 'artifacts' && (
          <ArtifactsTab
            orgId={orgId}
            flowRunId={flowRunId}
            initialVertexId={vertexResult.vertexId}
          />
        )}

        {/* Steps tab */}
        {activeTab === 'steps' && (
          <StepsTab
            orgId={orgId}
            flowRunId={flowRunId}
            selectedVertexId={vertexResult.vertexId}
          />
        )}

        {/* Details tab content */}
        {activeTab === 'details' && (
        <>
        {/* Actual cost row — only rendered when cost data is present on the result */}
        <div className="border-b border-border px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-fg">
            {t('snapshotInspector.column.actualCost.label')}
          </span>
          <span
            data-testid={`vertex-cost-${vertexResult.vertexId}`}
            className="ml-2 text-xs text-fg"
          >
            {vertexResult.costMicros !== undefined &&
            vertexResult.costMicros !== null &&
            BigInt(vertexResult.costMicros) > 0n ? (
              <span
                title={t('snapshotInspector.column.actualCost.tooltip', {
                  input: vertexResult.inputTokens ?? '0',
                  output: vertexResult.outputTokens ?? '0',
                  cacheWrite: vertexResult.cacheCreationTokens ?? '0',
                  cacheRead: vertexResult.cacheReadTokens ?? '0',
                })}
              >
                {formatUsdMicros(vertexResult.costMicros)}
                {vertexResult.usageEventId === null && (
                  <span
                    data-testid={`vertex-cost-fallback-${vertexResult.vertexId}`}
                    title={t('snapshotInspector.column.actualCost.localFallback')}
                    className="ml-1 text-amber-500"
                    aria-label={t('snapshotInspector.column.actualCost.localFallback')}
                  >
                    ⚠
                  </span>
                )}
              </span>
            ) : (
              <>{t('snapshotInspector.column.actualCost.empty')}</>
            )}
          </span>
        </div>

        {showIO && (
          <>
            <Section title={t('snapshotInspector.section.input')}>
              {inputQ.isLoading && (
                <p className="text-xs text-muted-fg">{t('snapshotInspector.loading')}</p>
              )}
              {inputQ.isError && (
                <p className="text-xs text-red-600">{t('snapshotInspector.loadFailed')}</p>
              )}
              {inputQ.data && inputQ.data.input === null && (
                <p className="text-xs italic text-muted-fg">{t('snapshotInspector.noInput')}</p>
              )}
              {inputQ.data && inputQ.data.input !== null && (
                <JsonView value={inputQ.data.input} />
              )}
            </Section>
            <Section title={t('snapshotInspector.section.output')}>
              {outputQ.isLoading && (
                <p className="text-xs text-muted-fg">{t('snapshotInspector.loading')}</p>
              )}
              {outputQ.isError && (
                <p className="text-xs text-red-600">{t('snapshotInspector.loadFailed')}</p>
              )}
              {outputQ.data && outputQ.data.output === null && (
                <p className="text-xs italic text-muted-fg">{t('snapshotInspector.noOutput')}</p>
              )}
              {outputQ.data && outputQ.data.output !== null && (
                <JsonView value={outputQ.data.output} />
              )}
            </Section>
          </>
        )}

        {vertexResult.error && (
          <Section title={t('snapshotInspector.section.error')} defaultOpen={true}>
            <dl className="space-y-1 text-xs">
              <div>
                <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.type')}:</dt>{' '}
                <dd className="inline font-mono">{vertexResult.error.errorType}</dd>
              </div>
              <div>
                <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.message')}:</dt>{' '}
                <dd className={cn('inline', 'text-red-600')}>{vertexResult.error.message}</dd>
              </div>
              <div>
                <dt className="inline text-muted-fg">{t('snapshotInspector.errorDetail.retryable')}:</dt>{' '}
                <dd className="inline">{String(vertexResult.error.retryable)}</dd>
              </div>
              {vertexResult.error.redactedStack && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-muted-fg">
                    {t('snapshotInspector.viewStack')}
                  </summary>
                  <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted/40 p-2 font-mono text-[10px]">
                    {vertexResult.error.redactedStack}
                  </pre>
                </details>
              )}
            </dl>
          </Section>
        )}

        {vertexResult.skipReason && (
          <Section title={t('snapshotInspector.section.skipReason')} defaultOpen={true}>
            <p className="text-xs">{vertexResult.skipReason}</p>
          </Section>
        )}

        {!showIO && !vertexResult.skipReason && !vertexResult.error && (
          <p className="px-3 py-4 text-xs italic text-muted-fg">
            {t('snapshotInspector.didNotRun')}
          </p>
        )}
        </>
        )}
      </div>
    </aside>
  );
}
