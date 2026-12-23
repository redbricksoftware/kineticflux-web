import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePlatformFlow } from '@/api/platform/usePlatformFlow';
import { LoadingState, LoadFailed, AppLink, Banner, Text, RefreshFailed } from '@/components/ui';

/**
 * Platform-admin read-only view of a single org's flow.
 *
 * v1: renders a JSON viewer of the raw flow graph data fetched via the
 * platform endpoint GET /platform/flows/:orgId/:flowId.
 *
 * TODO(v2): replace the JSON viewer with a full canvas embed.
 * Approach: add a `dataOverride` prop to FlowsCanvasPage + FlowsCanvasInner
 * so it skips the internal org-scoped useFlow fetch and accepts pre-fetched
 * graph data instead. Currently skipped because:
 *   1. useFlow inside FlowsCanvasInner always calls GET /organizations/:orgId/flows/:flowId
 *      using the admin's own orgId — the request would 404 for a cross-org flow.
 *   2. The shape returned by usePlatformFlow (PlatformFlowDetail.data = FlowGraph)
 *      diverges from what FlowsCanvasInner expects (a full FlowDetailDTO with
 *      draftVersion / publishedVersion nesting), requiring a non-trivial adapter.
 *   3. Total plumbing would exceed ~50 lines of canvas modifications, so the
 *      JSON viewer was chosen for v1 per the implementation plan.
 */
export function FlowReadOnlyPage() {
  const { t } = useTranslation('platform');
  const { orgId = '', flowId = '' } = useParams();
  const query = usePlatformFlow(orgId, flowId);
  const { data, isLoading } = query;

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <LoadingState label={t('common.loading')} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-screen items-center justify-center">
        <LoadFailed query={query} title={t('common.error')} />
      </div>
    );
  }

  const extLabel = data.externalOrgId ? ` (ext: ${data.externalOrgId})` : '';

  return (
    <div className="flex h-screen flex-col">
      <RefreshFailed query={query} />
      <header className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-700/50 dark:bg-amber-900/20">
        <div className="flex items-center justify-between">
          <Banner intent="warning" className="border-0 bg-transparent p-0">
            {t('flows.readOnly.banner', {
              flow: data.name,
              org: data.organizationName,
              ext: extLabel,
            })}
          </Banner>
          <AppLink href="/platform/flows">
            {t('flows.readOnly.backToInventory')}
          </AppLink>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-4">
        <div className="mb-3 space-y-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {t('flows.readOnly.graphDataLabel')}
          </p>
          <Text className="text-xs">
            {t('flows.readOnly.graphDataNote')}
          </Text>
        </div>

        {data.data == null ? (
          <Text>{t('flows.readOnly.noData')}</Text>
        ) : (
          <pre className="overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed dark:border-white/10 dark:bg-zinc-900">
            {JSON.stringify(data.data, null, 2)}
          </pre>
        )}
      </main>
    </div>
  );
}
