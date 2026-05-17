import { useParams, Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePlatformFlow } from '@/api/platform/usePlatformFlow';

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
  const { data, isLoading, isError } = usePlatformFlow(orgId, flowId);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-red-600">{t('common.error')}</p>
      </div>
    );
  }

  const extLabel = data.externalOrgId ? ` (ext: ${data.externalOrgId})` : '';

  return (
    <div className="flex h-screen flex-col">
      <header className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2">
        <div className="flex items-center justify-between">
          <p className="text-sm text-amber-900">
            {t('flows.readOnly.banner', {
              flow: data.name,
              org: data.organizationName,
              ext: extLabel,
            })}
          </p>
          <Link
            to="/platform/flows"
            className="rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            {t('flows.readOnly.backToInventory')}
          </Link>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-4">
        <div className="mb-3 space-y-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('flows.readOnly.graphDataLabel')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('flows.readOnly.graphDataNote')}
          </p>
        </div>

        {data.data == null ? (
          <p className="text-sm text-muted-foreground">{t('flows.readOnly.noData')}</p>
        ) : (
          <pre className="overflow-auto rounded-md border border-border bg-muted/40 p-4 text-xs leading-relaxed">
            {JSON.stringify(data.data, null, 2)}
          </pre>
        )}
      </main>
    </div>
  );
}
