import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import { SchemaTree } from './SchemaTree';
import { SampleJson } from './SampleJson';

interface Props {
  source: SchemaConfigDTO;
  recordIndex: number;
  onOpenPasteSample: () => void;
  onOpenSwagger: () => void;
  /**
   * Provided when `source.kind === 'upstream'`. Triggers a re-fetch of the
   * latest upstream output without closing the modal. The Refresh icon in
   * the upstream status banner calls this.
   */
  onRefreshUpstream?: () => Promise<void> | void;
  /**
   * Provided when an edge is wired into this Data Mapper's `source` input
   * AND the current source kind is NOT `upstream`. Rendering the button
   * lets the user opt the Source pane back into upstream mode after they
   * overrode it with Paste sample / Import OpenAPI, or for older flows
   * authored before the upstream-source feature shipped (where the
   * on-load auto-migration was skipped because the user had already
   * authored mappings).
   */
  onResetToUpstream?: () => void;
  /** Current scope path (e.g. '$', '$.items[*]'). Filters dynamic fields shown. */
  scope?: string;
  /** Dynamic fields authored in this data mapper config. */
  dynamicFields?: Array<{ id: string; name: string; scope: string; outputType: string; kind: string }>;
  /** Called when the user clicks an existing dynamic field row to edit it. */
  onDynamicFieldClick?: (id: string) => void;
  /** Called when the user clicks the "+ Dynamic" button to add a new field. */
  onAddDynamicField?: () => void;
}

export function SourcePane({
  source,
  recordIndex,
  onOpenPasteSample,
  onOpenSwagger,
  onRefreshUpstream,
  onResetToUpstream,
  scope,
  dynamicFields,
  onDynamicFieldClick,
  onAddDynamicField,
}: Props) {
  const { t } = useTranslation('canvas');
  const sampleData =
    source.kind === 'sample'
      ? source.data
      : source.kind === 'upstream'
        ? source.data
        : undefined;
  const currentRecord =
    Array.isArray(sampleData) ? (sampleData[recordIndex] ?? null) : sampleData ?? null;

  const fieldCount =
    source.inferred.kind === 'object' ? Object.keys(source.inferred.fields).length : 0;

  return (
    <Tabs.Root defaultValue="schema" className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-2 py-1.5 bg-card-bg border-b border-border">
        <Tabs.List className="flex gap-1">
          <Tabs.Trigger
            value="schema"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-fg data-[state=active]:text-bg text-muted-fg"
          >{t('dataMapper.source.schema')}</Tabs.Trigger>
          <Tabs.Trigger
            value="sample"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-fg data-[state=active]:text-bg text-muted-fg"
          >{t('dataMapper.source.sample')}</Tabs.Trigger>
        </Tabs.List>
        <div className="flex gap-1">
          {onResetToUpstream && source.kind !== 'upstream' && (
            <button
              type="button"
              onClick={onResetToUpstream}
              className="text-[10px] px-2 py-1 border border-indigo-300 text-indigo-700 rounded hover:bg-indigo-50"
              data-testid="source-reset-to-upstream"
              title={t('dataMapper.source.resetToUpstreamTitle')}
            >
              {t('dataMapper.source.resetToUpstream')}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPasteSample}
            className="text-[10px] px-2 py-1 border border-input rounded hover:bg-muted"
            data-testid="source-paste-sample"
          >
            {t('dataMapper.source.pasteSample')}
          </button>
          <button
            type="button"
            onClick={onOpenSwagger}
            className="text-[10px] px-2 py-1 border border-input rounded hover:bg-muted"
            data-testid="source-import-swagger"
          >
            {t('dataMapper.source.importOpenapi')}
          </button>
        </div>
      </div>
      {source.kind === 'upstream' ? (
        <UpstreamBanner
          source={source}
          fieldCount={fieldCount}
          onRefresh={onRefreshUpstream}
        />
      ) : (
        <div className="text-[10px] text-muted-fg px-2.5 py-1 bg-muted border-b border-border">
          {t('dataMapper.source.fieldCount', { count: fieldCount })} · {source.kind === 'sample' ? 'paste-sample inferred' : source.kind}
        </div>
      )}
      <Tabs.Content value="schema" className="flex-1 overflow-auto">
        <SchemaTree schema={source.inferred} side="source" values={asValueRecord(currentRecord)} />
        {dynamicFields?.filter((f) => f.scope === (scope ?? '$')).map((f) => (
          <div
            key={f.id}
            className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            onClick={() => onDynamicFieldClick?.(f.id)}
          >
            <span className="rounded bg-purple-100 px-1 text-[10px] font-bold text-purple-700 dark:bg-purple-900 dark:text-purple-300">
              {t('dataMapper.dynamicBadge')}
            </span>
            {f.kind === 'llm' && (
              <span className="rounded bg-pink-100 px-1 text-[10px] font-bold text-pink-700 dark:bg-pink-900 dark:text-pink-300">
                {t('dataMapper.dynamicAiBadge')}
              </span>
            )}
            <span className="text-sm">{f.name}</span>
            <span className="text-xs text-zinc-400">: {f.outputType}</span>
          </div>
        ))}
        {onAddDynamicField && (
          <button
            type="button"
            className="mt-1 flex items-center gap-1 px-3 py-1 text-xs text-purple-600 hover:text-purple-800 dark:text-purple-400"
            onClick={onAddDynamicField}
          >
            {t('dataMapper.dynamicAdd')}
          </button>
        )}
      </Tabs.Content>
      <Tabs.Content value="sample" className="flex-1 overflow-auto">
        <SampleJson data={currentRecord} side="source" />
      </Tabs.Content>
    </Tabs.Root>
  );
}

interface UpstreamBannerProps {
  source: Extract<SchemaConfigDTO, { kind: 'upstream' }>;
  fieldCount: number;
  onRefresh: (() => Promise<void> | void) | undefined;
}

function UpstreamBanner({ source, fieldCount, onRefresh }: UpstreamBannerProps) {
  const { t } = useTranslation('canvas');
  const hasData = source.capturedAt !== null;
  const captured = hasData ? formatRelative(source.capturedAt!) : null;
  return (
    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-fg px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950 border-b border-indigo-100 dark:border-indigo-900">
      <span>
        {hasData
          ? t('dataMapper.source.upstreamCaptured', {
              vertexId: source.vertexId,
              outputName: source.outputName,
              when: captured,
              count: fieldCount,
            })
          : t('dataMapper.source.upstreamNoRunYet', {
              vertexId: source.vertexId,
              outputName: source.outputName,
            })}
      </span>
      {onRefresh && (
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 border border-indigo-200 rounded hover:bg-indigo-100"
          data-testid="source-refresh-upstream"
          title={t('dataMapper.source.upstreamRefresh')}
          aria-label={t('dataMapper.source.upstreamRefresh')}
        >
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function asValueRecord(v: unknown): Record<string, unknown> | undefined {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  return undefined;
}

function formatRelative(iso: string): string {
  const captured = new Date(iso).getTime();
  if (Number.isNaN(captured)) return iso;
  const diffSec = Math.round((Date.now() - captured) / 1000);
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.round(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)}h ago`;
  return `${Math.round(diffSec / 86400)}d ago`;
}
