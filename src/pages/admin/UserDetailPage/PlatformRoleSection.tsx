import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RoleBadge } from '@/components/common/RoleBadge';
import { useGrantPlatformRole } from '@/api/admin-users/useGrantPlatformRole';
import { useRevokePlatformRole } from '@/api/admin-users/useRevokePlatformRole';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import type { AdminUserMembership } from '@/api/admin-users/types';

export interface PlatformRoleSectionProps {
  userId: string;
  memberships: AdminUserMembership[];
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function PlatformRoleSection({ userId, memberships }: PlatformRoleSectionProps) {
  const { t } = useTranslation('admin');
  const platformMemberships = (memberships ?? []).filter((m) => m.organizationId === null && m.isActive);
  const grantMutation = useGrantPlatformRole(userId);
  const revokeMutation = useRevokePlatformRole(userId);
  const pushAlert = useAlertStore((s) => s.push);

  const callerIsSuper = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.SUPER_ADMIN_SUPER_ADMIN),
  );

  const [grantOpen, setGrantOpen] = useState(false);
  const [grantRole, setGrantRole] = useState<RoleENUM.PLATFORM_ADMIN | RoleENUM.SUPER_ADMIN>(
    RoleENUM.PLATFORM_ADMIN,
  );
  const [grantError, setGrantError] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AdminUserMembership | null>(null);

  async function onGrant() {
    setGrantError(null);
    if (grantRole === RoleENUM.SUPER_ADMIN && !callerIsSuper) {
      setGrantError(t('userDetail.grantRole.superAdminOnly'));
      return;
    }
    try {
      await grantMutation.mutateAsync({ roleENUM: grantRole });
      pushAlert({ variant: 'success', title: t('userDetail.platformRoles.granted') });
      setGrantOpen(false);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('userDetail.platformRoles.couldNotGrant');
      setGrantError(msg);
    }
  }

  async function onRevoke() {
    if (!revokeTarget) return;
    try {
      await revokeMutation.mutateAsync(revokeTarget.roleMembershipId);
      pushAlert({ variant: 'success', title: t('userDetail.platformRoles.revoked') });
      setRevokeTarget(null);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('userDetail.platformRoles.couldNotRevoke');
      pushAlert({ variant: 'error', title: msg });
      setRevokeTarget(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle>{t('userDetail.platformRoles.title')}</CardTitle>
          <CardDescription>{t('userDetail.platformRoles.description')}</CardDescription>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setGrantOpen(true)}>
          {t('userDetail.platformRoles.grantButton')}
        </Button>
      </CardHeader>
      <CardContent>
        {platformMemberships.length === 0 ? (
          <p className="text-sm text-muted-fg">{t('userDetail.platformRoles.none')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {platformMemberships.map((m) => {
              const canRevoke = m.roleENUM !== RoleENUM.SUPER_ADMIN || callerIsSuper;
              return (
                <li key={m.roleMembershipId} className="flex items-center justify-between gap-4 px-3 py-2">
                  <div className="flex items-center gap-3">
                    <RoleBadge role={m.roleENUM} />
                    <span className="text-xs text-muted-fg">
                      {t('userDetail.platformRoles.grantedOn', { date: formatDate(m.createdAt) })}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRevokeTarget(m)}
                    disabled={!canRevoke}
                    title={canRevoke
                      ? t('userDetail.platformRoles.revokeTitle')
                      : t('userDetail.platformRoles.revokeDisabledTitle')}
                  >
                    {t('userDetail.platformRoles.revoke')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <Dialog open={grantOpen} onOpenChange={(o) => { setGrantOpen(o); if (!o) setGrantError(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('userDetail.grantRole.title')}</DialogTitle>
            <DialogDescription>
              {t('userDetail.grantRole.description')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="grant-role">{t('userDetail.grantRole.roleLabel')}</Label>
              <select
                id="grant-role"
                className="h-9 w-full rounded-md border border-input bg-bg px-2 text-sm"
                value={grantRole}
                onChange={(e) =>
                  setGrantRole(e.target.value as RoleENUM.PLATFORM_ADMIN | RoleENUM.SUPER_ADMIN)
                }
              >
                <option value={RoleENUM.PLATFORM_ADMIN}>{t('userDetail.grantRole.platformAdmin')}</option>
                <option value={RoleENUM.SUPER_ADMIN} disabled={!callerIsSuper}>
                  {!callerIsSuper
                    ? t('userDetail.grantRole.superAdminRequires')
                    : t('userDetail.grantRole.superAdmin')}
                </option>
              </select>
            </div>
            {grantError && (
              <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
                {grantError}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setGrantOpen(false)}
              disabled={grantMutation.isPending}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => void onGrant()}
              disabled={grantMutation.isPending}
            >
              {grantMutation.isPending ? t('userDetail.grantRole.granting') : t('userDetail.grantRole.submit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(o) => {
          if (!o) setRevokeTarget(null);
        }}
        title={t('userDetail.revokeConfirm.title')}
        description={
          revokeTarget
            ? t('userDetail.revokeConfirm.description', { role: revokeTarget.roleENUM })
            : undefined
        }
        confirmLabel={t('userDetail.revokeConfirm.label')}
        confirmVariant="destructive"
        onConfirm={onRevoke}
        isPending={revokeMutation.isPending}
      />
    </Card>
  );
}
