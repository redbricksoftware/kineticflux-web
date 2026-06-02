import { useEffect, useMemo, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Input,
  Select,
  Avatar,
  AvatarFallback,
  PrimaryButton,
  CancelButton,
  SaveButton,
  IconButton,
  DataTable,
  type DataTableColumn,
  TablePagination,
  RoleBadge,
  StatusBadge,
  Dropdown,
  DropdownButton,
  DropdownMenu,
  DropdownItem,
  FormDialog,
  Field,
  Label,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useListMemberships } from '@/api/memberships/useListMemberships';
import { useUpdateMembership } from '@/api/memberships/useUpdateMembership';
import { useRemoveMember } from '@/api/memberships/useRemoveMember';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import type { MembershipSummary } from '@/api/memberships/types';
import { AddMemberModal } from './AddMemberModal';
import { formatDateOnly } from '@/i18n/formatters';

const PAGE_SIZE = 20;

const ORG_ROLE_OPTIONS: { value: RoleENUM; label: string }[] = [
  { value: RoleENUM.VIEWER, label: 'Viewer' },
  { value: RoleENUM.MEMBER, label: 'Member' },
  { value: RoleENUM.OPERATOR, label: 'Operator' },
  { value: RoleENUM.ADMIN, label: 'Admin' },
  { value: RoleENUM.OWNER, label: 'Owner' },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

export interface MembersTabProps {
  orgId: string;
}

export function MembersTab({ orgId }: MembersTabProps) {
  const { t } = useTranslation('admin');
  const pushAlert = useAlertStore((s) => s.push);
  const canManage = useAuthStore((s) =>
    s.hasPermission(orgId, PermissionENUM.MEMBERSHIP_MANAGE),
  );

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleENUM | ''>('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<MembershipSummary | null>(null);
  const [roleEditTarget, setRoleEditTarget] = useState<MembershipSummary | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const params = useMemo(
    () => ({
      orgId,
      search: debouncedSearch || undefined,
      role: roleFilter || undefined,
      page,
      pageSize: PAGE_SIZE,
    }),
    [orgId, debouncedSearch, roleFilter, page],
  );
  const { data, isLoading, isError } = useListMemberships(params);

  const updateMembership = useUpdateMembership(orgId);
  const removeMember = useRemoveMember(orgId);

  async function onDeactivate(m: MembershipSummary) {
    try {
      await updateMembership.mutateAsync({
        membershipId: m.roleMembershipId,
        patch: { isActive: !m.isActive },
      });
      pushAlert({
        variant: 'success',
        title: m.isActive ? t('members.deactivated') : t('members.reactivated'),
      });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('members.couldNotUpdateMembership');
      pushAlert({ variant: 'error', title: msg });
    }
  }

  async function onConfirmRemove() {
    if (!removeTarget) return;
    try {
      await removeMember.mutateAsync(removeTarget.roleMembershipId);
      pushAlert({ variant: 'success', title: t('members.removed') });
      setRemoveTarget(null);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('members.couldNotRemove');
      pushAlert({ variant: 'error', title: msg });
      setRemoveTarget(null);
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const columns: DataTableColumn<MembershipSummary>[] = [
    {
      key: 'name',
      label: t('members.column.name'),
      render: (m) => (
        <div className="flex items-center gap-2">
          <Avatar className="size-8">
            <AvatarFallback>{initials(m.name)}</AvatarFallback>
          </Avatar>
          <span className="font-medium text-fg">{m.name}</span>
        </div>
      ),
    },
    {
      key: 'emailOrUserName',
      label: t('members.column.email'),
      render: (m) => <span className="text-muted-fg">{m.emailOrUserName}</span>,
    },
    {
      key: 'role',
      label: t('members.column.role'),
      render: (m) => <RoleBadge role={m.roleENUM} />,
    },
    {
      key: 'status',
      label: t('members.column.status'),
      render: (m) => (
        <StatusBadge intent={m.isActive ? 'success' : 'neutral'}>
          {m.isActive ? t('members.status.active') : t('members.status.inactive')}
        </StatusBadge>
      ),
    },
    {
      key: 'createdAt',
      label: t('members.column.joined'),
      render: (m) => <span className="text-muted-fg">{formatDateOnly(m.createdAt)}</span>,
    },
    {
      key: 'actions',
      label: '',
      className: 'w-10',
      render: (m) =>
        canManage ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Dropdown>
              <DropdownButton as={IconButton} aria-label={t('members.actions.ariaLabel')}>
                <MoreHorizontal className="h-4 w-4" data-slot="icon" />
              </DropdownButton>
              <DropdownMenu>
                <DropdownItem onClick={() => setRoleEditTarget(m)}>
                  {t('members.actions.changeRole')}
                </DropdownItem>
                <DropdownItem onClick={() => void onDeactivate(m)}>
                  {m.isActive ? t('members.actions.deactivate') : t('members.actions.reactivate')}
                </DropdownItem>
                <DropdownItem onClick={() => setRemoveTarget(m)}>
                  {t('members.actions.remove')}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t('members.searchAriaLabel')}
            placeholder={t('members.searchByNameOrEmail')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="sm:max-w-xs"
          />
          <Select
            className="sm:max-w-[12rem]"
            aria-label={t('members.roleLabel')}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter((e.target.value || '') as RoleENUM | '');
              setPage(1);
            }}
          >
            <option value="">{t('members.allRoles')}</option>
            {ORG_ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        {canManage && (
          <PrimaryButton type="button" onClick={() => setAddOpen(true)}>
            {t('members.addMemberButton')}
          </PrimaryButton>
        )}
      </div>

      {isError ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          {t('members.couldNotLoad')}
        </div>
      ) : (
        <DataTable<MembershipSummary>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(m) => m.roleMembershipId}
          isLoading={isLoading}
          emptyState={t('members.noMatch')}
        />
      )}

      {data && totalPages > 1 && (
        <TablePagination
          page={data.page}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      )}

      <AddMemberModal orgId={orgId} open={addOpen} onOpenChange={setAddOpen} />

      {roleEditTarget && (
        <ChangeRoleDialog
          key={roleEditTarget.roleMembershipId}
          target={roleEditTarget}
          onClose={() => setRoleEditTarget(null)}
          onSubmit={async (nextRole) => {
            try {
              await updateMembership.mutateAsync({
                membershipId: roleEditTarget.roleMembershipId,
                patch: { roleENUM: nextRole },
              });
              pushAlert({ variant: 'success', title: t('members.roleUpdated') });
              setRoleEditTarget(null);
            } catch (e: unknown) {
              const msg =
                (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
                t('members.couldNotUpdateRole');
              pushAlert({ variant: 'error', title: msg });
            }
          }}
          isPending={updateMembership.isPending}
        />
      )}

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(o) => {
          if (!o) setRemoveTarget(null);
        }}
        title={t('members.removeConfirm.title')}
        description={
          removeTarget
            ? t('members.removeConfirm.description', { name: removeTarget.name })
            : undefined
        }
        confirmLabel={t('members.removeConfirm.label')}
        confirmVariant="destructive"
        onConfirm={onConfirmRemove}
        isPending={removeMember.isPending}
      />
    </div>
  );
}

interface ChangeRoleDialogProps {
  target: MembershipSummary;
  onClose: () => void;
  onSubmit: (nextRole: RoleENUM) => Promise<void> | void;
  isPending?: boolean;
}

function ChangeRoleDialog({ target, onClose, onSubmit, isPending }: ChangeRoleDialogProps) {
  const { t } = useTranslation('admin');
  // Initialised from the target's current role; the parent re-mounts this
  // component (via `key`) when it switches to a different membership, which
  // keeps the form state in sync without a setState-in-effect.
  const [role, setRole] = useState<RoleENUM>(target.roleENUM);

  return (
    <FormDialog
      open
      onClose={onClose}
      title={t('members.changeRole.title')}
      description={t('members.changeRole.description', { name: target.name })}
      size="md"
      footer={
        <>
          <CancelButton type="button" onClick={onClose} disabled={isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton
            type="button"
            onClick={() => void onSubmit(role)}
            disabled={isPending || role === target.roleENUM}
          >
            {isPending ? t('members.changeRole.saving') : t('common:actions.save')}
          </SaveButton>
        </>
      }
    >
      <Field>
        <Label htmlFor="role-select">{t('members.roleLabel')}</Label>
        <Select
          id="role-select"
          value={role}
          onChange={(e) => setRole(e.target.value as RoleENUM)}
        >
          {ORG_ROLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
    </FormDialog>
  );
}
