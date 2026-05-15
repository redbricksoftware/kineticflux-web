import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { PageHeader } from '@/components/common/PageHeader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { RoleBadge } from '@/components/common/RoleBadge';
import { useListUsers } from '@/api/admin-users/useListUsers';
import type {
  AdminUserSummary,
  ListUsersParams,
  PlatformRoleFilter,
  UserStatusFilter,
} from '@/api/admin-users/types';
import { AddUserModal } from './AddUserModal';

const PAGE_SIZE = 20;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');
}

function formatJoined(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function UsersPage() {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const initialSearch = params.get('search') ?? '';
  const initialStatus = (params.get('status') as UserStatusFilter) ?? undefined;
  const initialPlatformRole = (params.get('platformRole') as PlatformRoleFilter) ?? undefined;
  const initialPage = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const [status, setStatus] = useState<UserStatusFilter>(initialStatus);
  const [platformRole, setPlatformRole] = useState<PlatformRoleFilter>(initialPlatformRole);
  const [page, setPage] = useState(initialPage);
  const [addOpen, setAddOpen] = useState(false);

  // Debounce: after 300ms of typing, commit the search input to the
  // query state and reset to page 1.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Mirror state to URL search params for shareability.
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch) next.set('search', debouncedSearch);
    if (status) next.set('status', status);
    if (platformRole) next.set('platformRole', platformRole);
    if (page !== 1) next.set('page', String(page));
    setParams(next, { replace: true });
  }, [debouncedSearch, status, platformRole, page, setParams]);

  function changeStatus(next: UserStatusFilter) {
    setStatus(next);
    setPage(1);
  }
  function changePlatformRole(next: PlatformRoleFilter) {
    setPlatformRole(next);
    setPage(1);
  }

  const queryParams: ListUsersParams = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      status,
      platformRole,
      page,
      pageSize: PAGE_SIZE,
    }),
    [debouncedSearch, status, platformRole, page],
  );
  const { data, isLoading, isError } = useListUsers(queryParams);

  const columns: DataTableColumn<AdminUserSummary>[] = [
    {
      key: 'name',
      label: t('users.column.name'),
      render: (u) => (
        <div className="flex items-center gap-2">
          <Avatar className="h-8 w-8">
            <AvatarFallback>{initials(u.name)}</AvatarFallback>
          </Avatar>
          <span className="font-medium text-fg">{u.name}</span>
        </div>
      ),
    },
    { key: 'emailOrUserName', label: t('users.column.email'), render: (u) => <span className="text-muted-fg">{u.emailOrUserName}</span> },
    {
      key: 'status',
      label: t('users.column.status'),
      render: (u) => (
        <span
          className={
            u.isAccountActive
              ? 'inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200'
              : 'inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-fg ring-1 ring-inset ring-border'
          }
        >
          {u.isAccountActive ? t('users.status.active') : t('users.status.inactive')}
        </span>
      ),
    },
    {
      key: 'platformRole',
      label: t('users.column.platformRole'),
      render: (u) => (u.platformRole ? <RoleBadge role={u.platformRole} /> : <span className="text-muted-fg">—</span>),
    },
    {
      key: 'createdAt',
      label: t('users.column.joined'),
      render: (u) => <span className="text-muted-fg">{formatJoined(u.createdAt)}</span>,
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={t('users.page.title')}
        subtitle={t('users.pageSubtitle')}
        action={
          <Button type="button" onClick={() => setAddOpen(true)}>
            {t('users.addUserButton')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t('users.searchAriaLabel')}
          placeholder={t('users.searchPlaceholder')}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="w-64"
        />
        <select
          aria-label={t('users.statusFilterAriaLabel')}
          className="h-9 rounded-md border border-input bg-bg px-2 text-sm"
          value={status ?? ''}
          onChange={(e) => changeStatus((e.target.value || undefined) as UserStatusFilter)}
        >
          <option value="">{t('users.allStatuses')}</option>
          <option value="active">{t('users.statusActive')}</option>
          <option value="inactive">{t('users.statusInactive')}</option>
        </select>
        <select
          aria-label={t('users.platformRoleFilterAriaLabel')}
          className="h-9 rounded-md border border-input bg-bg px-2 text-sm"
          value={platformRole ?? ''}
          onChange={(e) => changePlatformRole((e.target.value || undefined) as PlatformRoleFilter)}
        >
          <option value="">{t('users.allPlatformRoles')}</option>
          <option value="PLATFORM_ADMIN">{t('users.platformAdmin')}</option>
          <option value="SUPER_ADMIN">{t('users.superAdmin')}</option>
          <option value="NONE">{t('users.none')}</option>
        </select>
      </div>

      {isError ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          {t('users.couldNotLoad')}
        </div>
      ) : (
        <DataTable<AdminUserSummary>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(u) => u.userId}
          isLoading={isLoading}
          onRowClick={(u) => navigate(`/admin/users/${u.userId}`)}
          emptyState={t('users.noMatch')}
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

      <AddUserModal open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}
