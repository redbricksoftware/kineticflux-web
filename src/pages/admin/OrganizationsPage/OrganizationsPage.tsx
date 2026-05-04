import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { useListOrgs } from '@/api/organizations/useListOrgs';
import type {
  ListOrgsParams,
  OrganizationSummary,
  OrgActiveFilter,
} from '@/api/organizations/types';
import { useAuthStore } from '@/auth/authStore';
import { CreateOrgModal } from './CreateOrgModal';

const PAGE_SIZE = 20;

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function OrganizationsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const initialSearch = params.get('search') ?? '';
  const initialIsActive = (params.get('isActive') as OrgActiveFilter) ?? undefined;
  const initialPage = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [isActive, setIsActive] = useState<OrgActiveFilter>(initialIsActive);
  const [page, setPage] = useState(initialPage);
  const [createOpen, setCreateOpen] = useState(false);

  const canCreate = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
  );

  // Debounce search input → committed query value (300ms).
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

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
  const { data, isLoading, isError } = useListOrgs(queryParams);

  const columns: DataTableColumn<OrganizationSummary>[] = [
    {
      key: 'name',
      label: 'Name',
      render: (o) => <span className="font-medium text-fg">{o.name}</span>,
    },
    {
      key: 'slug',
      label: 'Slug',
      render: (o) => (
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-fg">
          {o.slug}
        </code>
      ),
    },
    {
      key: 'memberCount',
      label: 'Members',
      render: (o) =>
        typeof o.memberCount === 'number' ? (
          <span className="text-fg">{o.memberCount}</span>
        ) : (
          <span className="text-muted-fg">—</span>
        ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (o) => (
        <span
          className={
            o.isActive
              ? 'inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200'
              : 'inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-fg ring-1 ring-inset ring-border'
          }
        >
          {o.isActive ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (o) => <span className="text-muted-fg">{formatDate(o.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Organizations"
        subtitle="Manage tenant organizations across the platform."
        action={
          canCreate ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              + Create org
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search organizations"
          placeholder="Search by name or slug…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="w-64"
        />
        <select
          aria-label="Active filter"
          className="h-9 rounded-md border border-input bg-bg px-2 text-sm"
          value={isActive ?? ''}
          onChange={(e) => changeIsActive((e.target.value || undefined) as OrgActiveFilter)}
        >
          <option value="">All</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>

      {isError ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          Could not load organizations.
        </div>
      ) : (
        <DataTable<OrganizationSummary>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(o) => o.organizationId}
          isLoading={isLoading}
          onRowClick={(o) => navigate(`/admin/organizations/${o.organizationId}`)}
          emptyState="No organizations match these filters."
        />
      )}

      {data && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPageChange={setPage}
        />
      )}

      <CreateOrgModal open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
