import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Input,
  Select,
  PageHeader,
  DataTable,
  type DataTableColumn,
  TablePagination,
  PrimaryButton,
  StatusBadge,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import { useListOrgs } from '@/api/organizations/useListOrgs';
import { useOrgCreation } from '@/api/organizations/useOrgCreation';
import type {
  ListOrgsParams,
  OrganizationSummary,
  OrgActiveFilter,
} from '@/api/organizations/types';
import { useAuthStore } from '@/auth/authStore';
import { CreateOrgModal } from './CreateOrgModal';
import { formatDateOnly } from '@/i18n/formatters';

const PAGE_SIZE = 20;

export function OrganizationsPage() {
  const { t } = useTranslation('admin');
  const [params, setParams] = useSearchParams();

  const initialSearch = params.get('search') ?? '';
  const initialIsActive = (params.get('isActive') as OrgActiveFilter) ?? undefined;
  const initialPage = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [isActive, setIsActive] = useState<OrgActiveFilter>(initialIsActive);
  const [page, setPage] = useState(initialPage);
  const [createOpen, setCreateOpen] = useState(false);

  const mayCreate = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
  );
  const creation = useOrgCreation(mayCreate);
  // If it cannot be asked, the button stays: svc refuses with a reason.
  const canCreate = mayCreate && (creation.data?.available ?? creation.isError);

  // Debounce search input → committed query value (300ms).
  useEffect(() => {
    if (searchInput === debouncedSearch) return; // not on mount: the page is the one of the URL
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  // Mirror state to URL search params for shareability.
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch) next.set('search', debouncedSearch);
    if (isActive) next.set('isActive', isActive);
    if (page !== 1) next.set('page', String(page));
    setParams(next, { replace: true });
  }, [debouncedSearch, isActive, page, setParams]);

  function changeIsActive(next: OrgActiveFilter) {
    setIsActive(next);
    setPage(1);
  }

  const queryParams: ListOrgsParams = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      isActive,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debouncedSearch, isActive, page],
  );
  const query = useListOrgs(queryParams);
  const { data, isLoading, isError } = query;

  const columns: DataTableColumn<OrganizationSummary>[] = [
    {
      key: 'name',
      label: t('orgs.column.name'),
      render: (o) => <span className="font-medium text-fg">{o.name}</span>,
    },
    {
      key: 'slug',
      label: t('orgs.column.slug'),
      render: (o) => (
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-fg">
          {o.slug}
        </code>
      ),
    },
    {
      key: 'memberCount',
      label: t('orgs.column.members'),
      render: (o) =>
        typeof o.memberCount === 'number' ? (
          <span className="text-fg">{o.memberCount}</span>
        ) : (
          <span className="text-muted-fg">—</span>
        ),
    },
    {
      key: 'status',
      label: t('orgs.column.status'),
      render: (o) => (
        <StatusBadge intent={o.isActive ? 'success' : 'neutral'}>
          {o.isActive ? t('orgs.status.active') : t('orgs.status.inactive')}
        </StatusBadge>
      ),
    },
    {
      key: 'createdAt',
      label: t('orgs.column.created'),
      render: (o) => <span className="text-muted-fg">{formatDateOnly(o.createdAt)}</span>,
    },
  ];

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={t('organizations.page.title')}
        description={t('orgs.pageSubtitle')}
        actions={
          canCreate ? (
            <PrimaryButton type="button" onClick={() => setCreateOpen(true)}>
              {t('orgs.createButton')}
            </PrimaryButton>
          ) : undefined
        }
      />

      {mayCreate && creation.data?.available === false && (
        <p className="text-sm text-muted-fg">{t('orgs.onlyOne')}</p>
      )}

      <div role="search" className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t('orgs.searchAriaLabel')}
          placeholder={t('orgs.searchPlaceholder')}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="sm:max-w-xs"
        />
        <Select
          className="sm:max-w-[12rem]"
          aria-label={t('orgs.activeFilterAriaLabel')}
          value={isActive ?? ''}
          onChange={(e) => changeIsActive((e.target.value || undefined) as OrgActiveFilter)}
        >
          <option value="">{t('orgs.all')}</option>
          <option value="true">{t('orgs.active')}</option>
          <option value="false">{t('orgs.inactive')}</option>
        </Select>
      </div>

      <RefreshFailed query={query} />
      {isError && !data ? (
        <LoadFailed query={query} title={t('orgs.couldNotLoad')} />
      ) : (
        <DataTable<OrganizationSummary>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(o) => o.organizationId}
          isLoading={isLoading}
          rowLink={(o) => ({ href: `/admin/organizations/${o.organizationId}`, title: o.name })}
          emptyState={t('orgs.noMatch')}
        />
      )}

      {data && totalPages > 1 && (
        <TablePagination
          page={data.page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      )}

      <CreateOrgModal open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
