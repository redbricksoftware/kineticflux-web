import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListFlows } from '@/api/flows/useListFlows';
import { useOrgFlowDriftSummary } from '@/api/flows/useOrgFlowDriftSummary';
import { deriveDriftSeverity } from '@/lib/drift/deriveDriftSeverity';
import { TemplatesCatalogModal } from '@/modals/TemplatesCatalogModal';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  EmptyState,
  LoadingState,
  ErrorState,
  Input,
  Checkbox,
} from '@/components/ui';
import { useFlowFilters } from './useFlowFilters';
import { FlowRow } from './FlowRow';

export function FlowsListPage() {
  const { t } = useTranslation(['flows', 'common']);
  const orgId = useActiveOrgId() ?? '';
  // No active org (e.g. a platform/super admin not impersonating any org). Flows
  // are org-scoped, so creation is impossible without one — block it rather than
  // letting the modal silently no-op on an empty orgId.
  const hasOrg = orgId.length > 0;
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canEdit = hasPermission(orgId, PermissionENUM.FLOW_EDIT);
  const canDelete = hasPermission(orgId, PermissionENUM.FLOW_DELETE);

  const { data, isLoading, error } = useListFlows(orgId);
  const { data: driftMap } = useOrgFlowDriftSummary(orgId);
  const driftedFlowIds = useMemo(() => {
    const s = new Set<string>();
    driftMap?.forEach((rowSummary, flowId) => {
      const { severity } = deriveDriftSeverity(rowSummary);
      if (severity === 'breaking' || severity === 'updates') s.add(flowId);
    });
    return s;
  }, [driftMap]);
  const [searchParams, setSearchParams] = useSearchParams();
  // WEB-BUG-021: dashboard ConnectorStatusTable rows deep-link here with
  // ?connector=<vendor> — seed the filter once on mount (mirrors the ?new=1
  // pattern below) rather than keeping it URL-synced on every filter change.
  const connectorParam = searchParams.get('connector') ?? undefined;
  const {
    search,
    setSearch,
    showDisabled,
    setShowDisabled,
    driftOnly,
    setDriftOnly,
    connectorVendor,
    setConnectorVendor,
    filtered,
  } = useFlowFilters(data, driftedFlowIds, connectorParam);

  const [catalogOpen, setCatalogOpen] = useState(false);

  const newParam = searchParams.get('new');
  useEffect(() => {
    if (newParam !== '1') return;
    if (canEdit && hasOrg) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCatalogOpen(true);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('new');
        return next;
      },
      { replace: true },
    );
  }, [newParam, canEdit, hasOrg, setSearchParams]);

  // Strip the one-time ?connector= seed once consumed into filter state above
  // so a later manual clear doesn't get re-applied by a stale URL on refresh.
  useEffect(() => {
    if (!connectorParam) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('connector');
        return next;
      },
      { replace: true },
    );
  }, [connectorParam, setSearchParams]);

  const clearConnectorFilter = () => setConnectorVendor('');
  const clearAllFilters = () => {
    setSearch('');
    setDriftOnly(false);
    setConnectorVendor('');
    if (!showDisabled) setShowDisabled(true);
  };
  const hasAnyFlows = (data?.length ?? 0) > 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <PageHeader
        title={t('flows:page.title')}
        actions={
          <>
            {driftedFlowIds.size > 0 && (
              // eslint-disable-next-line no-restricted-syntax -- drift rollup pill; no Catalyst intent variant matches the amber notice treatment
              <button
                type="button"
                data-testid="drift-rollup"
                aria-pressed={driftOnly}
                onClick={() => setDriftOnly(!driftOnly)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ${driftOnly ? 'bg-orange-200 text-orange-900 dark:bg-orange-900/60 dark:text-orange-200' : 'bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/40 dark:text-orange-300'}`}
              >
                <RefreshCw size={14} aria-hidden="true" />
                {t('flows:drift.rollup', { count: driftedFlowIds.size })}
              </button>
            )}
            {canEdit ? (
              <PrimaryButton
                type="button"
                onClick={() => setCatalogOpen(true)}
                disabled={!hasOrg}
                title={hasOrg ? undefined : t('flows:list.newFlowNoOrgHint')}
              >
                + {t('flows:list.newFlow')}
              </PrimaryButton>
            ) : null}
          </>
        }
      />

      <div role="search" className="mb-4 flex flex-wrap items-center gap-4">
        <Input
          type="search"
          aria-label={t('flows:list.search.placeholder')}
          placeholder={t('flows:list.search.placeholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox
            checked={showDisabled}
            onChange={setShowDisabled}
            aria-label={t('common:home.showDisabled')}
          />
          {t('common:home.showDisabled')}
        </label>
        {connectorVendor && (
          // eslint-disable-next-line no-restricted-syntax -- dismissible filter chip; no Catalyst intent variant matches the compact pill+clear-button treatment
          <button
            type="button"
            onClick={clearConnectorFilter}
            aria-label={t('flows:list.connectorFilter.clear', { vendor: connectorVendor })}
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300"
          >
            {t('flows:list.connectorFilter', { vendor: connectorVendor })}
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>

      {!hasOrg && (
        <p className="text-sm text-muted-foreground">{t('flows:list.noOrgHint')}</p>
      )}

      {hasOrg && isLoading && (
        <LoadingState label={t('common:status.loading')} />
      )}

      {hasOrg && !isLoading && error && (
        <ErrorState title={t('common:home.failedToLoadFlows')} />
      )}

      {hasOrg && !isLoading && !error && filtered.length === 0 && (
        hasAnyFlows ? (
          <EmptyState
            title={t('flows:list.emptySearch.title')}
            action={
              <SecondaryButton type="button" onClick={clearAllFilters}>
                {t('common:actions.clear')}
              </SecondaryButton>
            }
          />
        ) : (
          <EmptyState
            title={canEdit ? t('common:home.noFlowsHint') : t('common:home.noFlowsShort')}
          />
        )
      )}

      {hasOrg && !isLoading && !error && filtered.length > 0 && (
        <div className="flex flex-col gap-2">
          {filtered.map((row) => (
            <FlowRow key={row.flowId} row={row} canEdit={canEdit} canDelete={canDelete} drift={driftMap?.get(row.flowId)} />
          ))}
        </div>
      )}

      <TemplatesCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
      />
    </div>
  );
}
