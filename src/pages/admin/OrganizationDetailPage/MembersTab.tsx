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
  RefreshFailed,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useListMemberships } from '@/api/memberships/useListMemberships';
import { useUpdateMembership } from '@/api/memberships/useUpdateMembership';
import { useRemoveMember } from '@/api/memberships/useRemoveMember';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import type { MembershipSummary } from '@/api/memberships/types';
import { AddMemberModal } from './AddMemberModal';
import { FirstOwner } from './FirstOwner';
import { formatDateOnly } from '@/i18n/formatters';

const PAGE_SIZE = 20;

// Labels are resolved at render time (inside the component) via t() so they
// track the active locale. See PATTERN-ENUMLABEL.
const ORG_ROLE_ENUM_VALUES: RoleENUM[] = [
  RoleENUM.VIEWER,
  RoleENUM.MEMBER,
  RoleENUM.OPERATOR,
  RoleENUM.ADMIN,
  RoleENUM.OWNER,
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

  const isSuperAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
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
  const query = useListMemberships(params);
  const { data, isLoading, isError } = query;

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
    } catch {
      // The global MutationCache.onError sink says why; a second alert here would repeat it.
    }
  }

  async function onConfirmRemove() {
    if (!removeTarget) return;
    try {
      await removeMember.mutateAsync(removeTarget.roleMembershipId);
      pushAlert({ variant: 'success', title: t('members.removed') });
      setRemoveTarget(null);
    } catch {
      setRemoveTarget(null); // the sink tells the user, see onDeactivate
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
      {isSuperAdmin && <FirstOwner orgId={orgId} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="search" className="flex flex-wrap items-center gap-2">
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
            {ORG_ROLE_ENUM_VALUES.map((role) => (
              <option key={role} value={role}>
                {t(`orgRole.${role}`)}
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

      <RefreshFailed query={query} />
      {isError && !data ? (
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
            } catch {
              // As in onDeactivate.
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
  // Fall back to MEMBER when the target has a custom/null role so the
  // dropdown has a valid initial value; the 'Save' button stays enabled so the
  // admin explicitly assigns a built-in role (web-05-F1).
  const [role, setRole] = useState<RoleENUM>(target.roleENUM ?? RoleENUM.MEMBER);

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
          {ORG_ROLE_ENUM_VALUES.map((r) => (
            <option key={r} value={r}>
              {t(`orgRole.${r}`)}
            </option>
          ))}
        </Select>
      </Field>
    </FormDialog>
  );
}
