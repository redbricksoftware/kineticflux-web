import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListFlows } from '@/api/flows/useListFlows';
import { TemplatesCatalogModal } from '@/modals/TemplatesCatalogModal';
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
  const { search, setSearch, showDisabled, setShowDisabled, filtered } = useFlowFilters(data);

  const [catalogOpen, setCatalogOpen] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('flows:page.title')}</h1>
        {canEdit && (
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            disabled={!hasOrg}
            title={hasOrg ? undefined : t('flows:list.newFlowNoOrgHint')}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-primary"
          >
            + {t('flows:list.newFlow')}
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input
          type="search"
          aria-label={t('flows:list.search.placeholder')}
          placeholder={t('flows:list.search.placeholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showDisabled}
            onChange={(e) => setShowDisabled(e.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          {t('common:home.showDisabled')}
        </label>
      </div>

      {!hasOrg && (
        <p className="text-sm text-muted-foreground">{t('flows:list.noOrgHint')}</p>
      )}

      {hasOrg && isLoading && (
        <p className="text-sm text-muted-foreground">{t('common:status.loading')}</p>
      )}

      {hasOrg && !isLoading && error && (
        <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
          {t('common:home.failedToLoadFlows')}
        </div>
      )}

      {hasOrg && !isLoading && !error && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {canEdit ? t('common:home.noFlowsHint') : t('common:home.noFlowsShort')}
        </p>
      )}

      {hasOrg && !isLoading && !error && filtered.length > 0 && (
        <div className="flex flex-col gap-2">
          {filtered.map((row) => (
            <FlowRow key={row.flowId} row={row} canEdit={canEdit} canDelete={canDelete} />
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
