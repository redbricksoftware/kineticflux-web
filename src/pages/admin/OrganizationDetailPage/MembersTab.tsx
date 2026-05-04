import { useEffect, useMemo, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RoleBadge } from '@/components/common/RoleBadge';
import { useListMemberships } from '@/api/memberships/useListMemberships';
import { useUpdateMembership } from '@/api/memberships/useUpdateMembership';
import { useRemoveMember } from '@/api/memberships/useRemoveMember';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import type { MembershipSummary } from '@/api/memberships/types';
import { AddMemberModal } from './AddMemberModal';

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

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export interface MembersTabProps {
  orgId: string;
}

export function MembersTab({ orgId }: MembersTabProps) {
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
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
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
        title: m.isActive ? 'Member deactivated' : 'Member reactivated',
      });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not update membership';
      pushAlert({ variant: 'error', title: msg });
    }
  }

  async function onConfirmRemove() {
    if (!removeTarget) return;
    try {
      await removeMember.mutateAsync(removeTarget.roleMembershipId);
      pushAlert({ variant: 'success', title: 'Member removed' });
      setRemoveTarget(null);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not remove member';
      pushAlert({ variant: 'error', title: msg });
      setRemoveTarget(null);
    }
  }

  const columns: DataTableColumn<MembershipSummary>[] = [
    {
      key: 'name',
      label: 'Name',
      render: (m) => (
        <div className="flex items-center gap-2">
          <Avatar className="h-8 w-8">
            <AvatarFallback>{initials(m.name)}</AvatarFallback>
          </Avatar>
          <span className="font-medium text-fg">{m.name}</span>
        </div>
      ),
    },
    {
      key: 'emailOrUserName',
      label: 'Email',
      render: (m) => <span className="text-muted-fg">{m.emailOrUserName}</span>,
    },
    {
      key: 'role',
      label: 'Role',
      render: (m) => <RoleBadge role={m.roleENUM} />,
    },
    {
      key: 'status',
      label: 'Status',
      render: (m) => (
        <span
          className={
            m.isActive
              ? 'inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200'
              : 'inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-fg ring-1 ring-inset ring-border'
          }
        >
          {m.isActive ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Joined',
      render: (m) => <span className="text-muted-fg">{formatDate(m.createdAt)}</span>,
    },
    {
      key: 'actions',
      label: '',
      className: 'w-10',
      render: (m) =>
        canManage ? (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Member actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setRoleEditTarget(m)}>
                  Change role
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void onDeactivate(m)}>
                  {m.isActive ? 'Deactivate' : 'Reactivate'}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => setRemoveTarget(m)}
                  className="text-red-700 focus:text-red-700"
                >
                  Remove
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Search members"
            placeholder="Search by name or email…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-64"
          />
          <select
            aria-label="Role filter"
            className="h-9 rounded-md border border-input bg-bg px-2 text-sm"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter((e.target.value || '') as RoleENUM | '');
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            {ORG_ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {canManage && (
          <Button type="button" onClick={() => setAddOpen(true)}>
            + Add member
          </Button>
        )}
      </div>

      {isError ? (
        <div role="alert" className="rounded-md border border-border bg-bg p-4 text-sm text-muted-fg">
          Could not load members.
        </div>
      ) : (
        <DataTable<MembershipSummary>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(m) => m.roleMembershipId}
          isLoading={isLoading}
          emptyState="No members match these filters."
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
              pushAlert({ variant: 'success', title: 'Role updated' });
              setRoleEditTarget(null);
            } catch (e: unknown) {
              const msg =
                (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
                'Could not update role';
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
        title="Remove member?"
        description={
          removeTarget
            ? `${removeTarget.name} will lose access to this organization. You can re-add them later.`
            : undefined
        }
        confirmLabel="Remove"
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
  // Initialised from the target's current role; the parent re-mounts this
  // component (via `key`) when it switches to a different membership, which
  // keeps the form state in sync without a setState-in-effect.
  const [role, setRole] = useState<RoleENUM>(target.roleENUM);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>
            Update the role for {target.name}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="role-select">Role</Label>
            <select
              id="role-select"
              className="h-9 w-full rounded-md border border-input bg-bg px-2 text-sm"
              value={role}
              onChange={(e) => setRole(e.target.value as RoleENUM)}
            >
              {ORG_ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void onSubmit(role)}
            disabled={isPending || role === target.roleENUM}
          >
            {isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
