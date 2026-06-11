import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PermissionENUM, RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  SecondaryButton,
  CancelButton,
  PrimaryButton,
  FormDialog,
  Field,
  Label,
  Select,
  Banner,
  RoleBadge,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useGrantPlatformRole } from '@/api/admin-users/useGrantPlatformRole';
import { useRevokePlatformRole } from '@/api/admin-users/useRevokePlatformRole';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import type { AdminUserMembership } from '@/api/admin-users/types';
import { formatDateOnly } from '@/i18n/formatters';

export interface PlatformRoleSectionProps {
  userId: string;
  memberships: AdminUserMembership[];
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
    <div className="rounded-lg border border-border bg-bg shadow-sm">
      <div className="flex flex-row items-start justify-between space-y-0 p-6">
        <div>
          <h3 className="text-lg font-semibold leading-none tracking-tight">{t('userDetail.platformRoles.title')}</h3>
          <p className="mt-1 text-sm text-muted-fg">{t('userDetail.platformRoles.description')}</p>
        </div>
        {/* web-31-F1: The svc POST /admin/users/:userId/platform-role requires
            SUPER_ADMIN_SUPER_ADMIN for ANY grant (not just the SUPER_ADMIN option).
            Hide the button entirely for non-super callers to avoid a guaranteed-403
            dead-end.  Revoke is handled per-row below with its own canRevoke guard. */}
        {callerIsSuper && (
          <SecondaryButton type="button" onClick={() => setGrantOpen(true)}>
            {t('userDetail.platformRoles.grantButton')}
          </SecondaryButton>
        )}
      </div>
      <div className="p-6 pt-0">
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
                      {t('userDetail.platformRoles.grantedOn', { date: formatDateOnly(m.createdAt) })}
                    </span>
                  </div>
                  <SecondaryButton
                    type="button"
                    onClick={() => setRevokeTarget(m)}
                    disabled={!canRevoke}
                    title={canRevoke
                      ? t('userDetail.platformRoles.revokeTitle')
                      : t('userDetail.platformRoles.revokeDisabledTitle')}
                  >
                    {t('userDetail.platformRoles.revoke')}
                  </SecondaryButton>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <FormDialog
        open={grantOpen}
        onClose={() => { setGrantOpen(false); setGrantError(null); }}
        title={t('userDetail.grantRole.title')}
        description={t('userDetail.grantRole.description')}
        size="md"
        footer={
          <>
            <CancelButton
              type="button"
              onClick={() => setGrantOpen(false)}
              disabled={grantMutation.isPending}
            >
              {t('common:actions.cancel')}
            </CancelButton>
            <PrimaryButton
              type="button"
              onClick={() => void onGrant()}
              disabled={grantMutation.isPending}
            >
              {grantMutation.isPending ? t('userDetail.grantRole.granting') : t('userDetail.grantRole.submit')}
            </PrimaryButton>
          </>
        }
      >
        <div className="space-y-4">
          <Field>
            <Label htmlFor="grant-role">{t('userDetail.grantRole.roleLabel')}</Label>
            <Select
              id="grant-role"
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
            </Select>
          </Field>
          {grantError && (
            <div role="alert">
              <Banner intent="danger">{grantError}</Banner>
            </div>
          )}
        </div>
      </FormDialog>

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
    </div>
  );
}
