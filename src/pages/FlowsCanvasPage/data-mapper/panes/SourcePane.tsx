import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { Tabs, TabList, Tab, TabPanels, TabPanel, SecondaryButton, IconButton, CancelButton } from '@/components/ui';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { Pip, SchemaTree } from './SchemaTree';
import { dynamicPath, isDynamicName } from '../dmUtils';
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
  /** The last run gave the output, but it was too large to be kept. */
  isUpstreamTooLarge?: boolean;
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
  /** Human-readable name for the upstream step (falls back to vertexId). */
  upstreamName?: string;
  /** Current scope path (e.g. '$', '$.items[*]'). Filters dynamic fields shown. */
  scope?: string;
  /** Dynamic fields authored in this data mapper config. */
  dynamicFields?: Array<{ id: string; name: string; scope: string; outputType: string; kind: string }>;
  /** Called when the user clicks an existing dynamic field row to edit it. */
  onDynamicFieldClick?: (id: string) => void;
  /** Called when the user clicks the "+ Dynamic" button to add a new field. */
  onAddDynamicField?: () => void;
  /** R3 finding #19: keyboard mapping callbacks forwarded from DataMapperModal. */
  onPipKeyboardActivate?: (path: string) => void;
  keyboardPickedPath?: string | null;
}

export function SourcePane({
  source,
  recordIndex,
  onOpenPasteSample,
  onOpenSwagger,
  onRefreshUpstream,
  isUpstreamTooLarge = false,
  onResetToUpstream,
  upstreamName,
  scope,
  dynamicFields,
  onDynamicFieldClick,
  onAddDynamicField,
  onPipKeyboardActivate,
  keyboardPickedPath,
}: Props) {
  const { t } = useTranslation('canvas');
  const [selectedTab, setSelectedTab] = useState(0);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const toggle = (path: string) =>
    setCollapsed((before) => (before.has(path) ? new Set([...before].filter((p) => p !== path)) : new Set([...before, path])));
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
    <div className="flex flex-col h-full overflow-hidden">
      <Tabs selectedIndex={selectedTab} onChange={setSelectedTab}>
        <div className="bg-card-bg border-b border-border">
          <TabList className="flex gap-1 px-2">
            <Tab>{t('dataMapper.source.schema')}</Tab>
            <Tab>{t('dataMapper.source.sample')}</Tab>
          </TabList>
          {/* A row of their own: next to the tabs, their texts broke into two lines. */}
          <div className="flex flex-wrap gap-1.5 px-2 py-1.5 *:whitespace-nowrap *:px-2! *:py-1! *:text-xs/5!">
            {onResetToUpstream && source.kind !== 'upstream' && (
              <SecondaryButton
                type="button"
                onClick={onResetToUpstream}
                data-testid="source-reset-to-upstream"
                title={t('dataMapper.source.resetToUpstreamTitle')}
              >
                {t('dataMapper.source.resetToUpstream')}
              </SecondaryButton>
            )}
            <SecondaryButton
              type="button"
              onClick={onOpenPasteSample}
              data-testid="source-paste-sample"
              aria-label={t('dataMapper.source.pasteSampleAria')}
            >
              {t('dataMapper.source.pasteSample')}
            </SecondaryButton>
            <SecondaryButton
              type="button"
              onClick={onOpenSwagger}
              data-testid="source-import-swagger"
            >
              {t('dataMapper.source.importOpenapi')}
            </SecondaryButton>
          </div>
        </div>
        {source.kind === 'upstream' ? (
          <UpstreamBanner
            source={source}
            upstreamName={upstreamName}
            fieldCount={fieldCount}
            onRefresh={onRefreshUpstream}
            isTooLarge={isUpstreamTooLarge}
          />
        ) : (
          <div className="text-[10px] text-muted-fg px-2.5 py-1 bg-muted border-b border-border">
            {t('dataMapper.source.fieldCount', { count: fieldCount })} · {t(`dataMapper.source.kind.${source.kind}`, { defaultValue: source.kind })}
          </div>
        )}
        <TabPanels className="flex-1 overflow-auto mt-0">
          <TabPanel className="flex-1 overflow-auto">
            <SchemaTree
              schema={source.inferred}
              side="source"
              collapsed={collapsed}
              onToggle={toggle}
              values={asValueRecord(currentRecord)}
              onPipKeyboardActivate={onPipKeyboardActivate}
              keyboardPickedPath={keyboardPickedPath}
            />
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
                {f.scope === '$' && isDynamicName(f.name) && (
                  <span className="ml-auto" onClick={(e) => e.stopPropagation()}>
                    <Pip
                      side="right"
                      path={dynamicPath(f.name)}
                      onKeyboardActivate={onPipKeyboardActivate}
                      isPickedSource={keyboardPickedPath === dynamicPath(f.name)}
                    />
                  </span>
                )}
              </div>
            ))}
            {onAddDynamicField && (
              <CancelButton
                type="button"
                className="mt-1 text-xs text-purple-600 hover:text-purple-800 dark:text-purple-400"
                onClick={onAddDynamicField}
              >
                {t('dataMapper.dynamicAdd')}
              </CancelButton>
            )}
          </TabPanel>
          <TabPanel className="flex-1 overflow-auto">
            <SampleJson data={currentRecord} side="source" />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}

interface UpstreamBannerProps {
  source: Extract<SchemaConfigDTO, { kind: 'upstream' }>;
  upstreamName?: string;
  fieldCount: number;
  onRefresh: (() => Promise<void> | void) | undefined;
  isTooLarge: boolean;
}

function UpstreamBanner({ source, upstreamName, fieldCount, onRefresh, isTooLarge }: UpstreamBannerProps) {
  const { t } = useTranslation('canvas');
  const hasData = source.capturedAt !== null;
  const captured = hasData ? formatRelative(source.capturedAt!) : null;
  const displayVertex = upstreamName ?? source.vertexId;
  return (
    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-fg px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950 border-b border-indigo-100 dark:border-indigo-900">
      <span>
        {hasData
          ? t('dataMapper.source.upstreamCaptured', {
              vertexId: displayVertex,
              outputName: source.outputName,
              when: captured,
              count: fieldCount,
            })
          : isTooLarge ? t('dataMapper.source.upstreamOf', { vertexId: displayVertex, outputName: source.outputName }) : t('dataMapper.source.upstreamNoRunYet', {
              vertexId: displayVertex,
              outputName: source.outputName,
            })}
        {isTooLarge && <span role="status" className="block text-amber-700 dark:text-amber-400">{t('dataMapper.source.upstreamTooLarge')}</span>}
      </span>
      {onRefresh && (
        <IconButton
          type="button"
          onClick={() => void onRefresh()}
          data-testid="source-refresh-upstream"
          title={t('dataMapper.source.upstreamRefresh')}
          aria-label={t('dataMapper.source.upstreamRefresh')}
        >
          <RefreshCw data-slot="icon" className="w-3 h-3" aria-hidden="true" />
        </IconButton>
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
