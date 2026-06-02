import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListFlows } from '@/api/flows/useListFlows';
import { TemplatesCatalogModal } from '@/modals/TemplatesCatalogModal';
import {
  PageHeader,
  PrimaryButton,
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
      <PageHeader
        title={t('flows:page.title')}
        actions={
          canEdit ? (
            <PrimaryButton
              type="button"
              onClick={() => setCatalogOpen(true)}
              disabled={!hasOrg}
              title={hasOrg ? undefined : t('flows:list.newFlowNoOrgHint')}
            >
              + {t('flows:list.newFlow')}
            </PrimaryButton>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-4">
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
        <EmptyState
          title={canEdit ? t('common:home.noFlowsHint') : t('common:home.noFlowsShort')}
        />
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
