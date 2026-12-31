import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Input,
  Label,
  Field,
  Fieldset,
  FieldGroup,
  SaveButton,
  SecondaryButton,
  Avatar,
  AvatarFallback,
  AppLink,
  Banner,
  LoadFailed,
  RefreshFailed,
  EditsOf,
  UnsavedForm,
} from '@/components/ui';
import { areOrganizationsUnreadable, organizationsLeftAlone } from '@/api/admin-users/useCloseAdministrator';
import { useGetUser } from '@/api/admin-users/useGetUser';
import { useSendSetPasswordLink } from '@/api/admin-users/useSendSetPasswordLink';
import { useUpdateUser } from '@/api/admin-users/useUpdateUser';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { CloseAdministrator } from './CloseAdministrator';
import { PlatformRoleSection } from './PlatformRoleSection';

interface ProfileForm {
  name: string;
  isAccountActive: boolean;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  return parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

export function UserDetailPage() {
  const { t } = useTranslation('admin');
  const { userId } = useParams<{ userId: string }>();
  const query = useGetUser(userId);
  const { data: user, isLoading } = query;
  const updateUser = useUpdateUser(userId ?? '');
  const sendLink = useSendSetPasswordLink(userId ?? '');
  const pushAlert = useAlertStore((s) => s.push);
  const isSuperAdmin = useAuthStore((s) => s.hasPermission(null, PermissionENUM.SUPER_ADMIN_SUPER_ADMIN));
  // Why this person's account could not be closed: nobody else is left to administer these.
  const [leftAlone, setLeftAlone] = useState<{ userId: string; organizationIds: string[]; unreadable: boolean } | null>(null);

  const { register, handleSubmit, reset, control, formState } = useForm<ProfileForm>({
    defaultValues: { name: '', isAccountActive: true },
  });
  const isActive = useWatch({ control, name: 'isAccountActive' });

  useEffect(() => {
    if (user) reset({ name: user.name, isAccountActive: user.isAccountActive });
  }, [user, reset]);

  const onSave = handleSubmit(async (values) => {
    if (!user) return;
    const patch: { name?: string; isAccountActive?: boolean } = {};
    if (values.name !== user.name) patch.name = values.name;
    if (values.isAccountActive !== user.isAccountActive) patch.isAccountActive = values.isAccountActive;
    if (Object.keys(patch).length === 0) return;
    try {
      await updateUser.mutateAsync(patch);
      setLeftAlone(null);
      pushAlert({ variant: 'success', title: t('userDetail.updated') });
    } catch (e: unknown) {
      // The global MutationCache.onError sink says why, as in the organization's SettingsTab.
      setLeftAlone({ userId: user.userId, organizationIds: organizationsLeftAlone(e), unreadable: areOrganizationsUnreadable(e) });
    }
  });

  async function onSendLink() {
    if (!user) return;
    try {
      const { setPasswordLinkSent, mailSetUp } = await sendLink.mutateAsync();
      pushAlert(
        setPasswordLinkSent
          ? { variant: 'success', title: t('userDetail.passwordLink.sent', { email: user.emailOrUserName }) }
          : mailSetUp
            ? { variant: 'error', title: t('userDetail.passwordLink.notSent') }
            : { variant: 'error', title: t('userDetail.passwordLink.mailNotSetUp'), ttl: null },
      );
    } catch {
      // The global MutationCache.onError sink says why.
    }
  }

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-fg">{t('userDetail.loading')}</div>;
  }
  if (!user) {
    return (
      <div className="space-y-4 p-6">
        <AppLink href="/admin/users">
          {t('userDetail.backToUsers')}
        </AppLink>
        <LoadFailed query={query} title={t('userDetail.couldNotLoad')} />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <RefreshFailed query={query} />
      <nav className="text-xs text-muted-fg">
        <AppLink href="/admin/users">
          {t('users.page.title')}
        </AppLink>
        <span className="mx-1">/</span>
        <span className="text-fg">{user.name}</span>
      </nav>

      <div className="flex items-center gap-3">
        <Avatar className="size-12">
          <AvatarFallback>{initials(user.name)}</AvatarFallback>
        </Avatar>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{user.name}</h1>
          <p className="text-sm text-muted-fg">{user.emailOrUserName}</p>
        </div>
      </div>

      {/* ── Profile card ── */}
      <div className="rounded-lg border border-border bg-bg shadow-sm">
        <div className="p-6">
          <h3 className="text-lg font-semibold leading-none tracking-tight">{t('userDetail.profile.title')}</h3>
          <p className="mt-1 text-sm text-muted-fg">{t('userDetail.profile.description')}</p>
        </div>
        <div className="p-6 pt-0">
          <form onSubmit={onSave} className="space-y-4">
            <UnsavedForm active={formState.isDirty} />
            <Fieldset>
              <FieldGroup>
                <Field>
                  <Label htmlFor="email">{t('userDetail.emailLabel')}</Label>
                  <Input id="email" value={user.emailOrUserName} disabled readOnly />
                </Field>
                <Field>
                  <Label htmlFor="name">{t('userDetail.nameLabel')}</Label>
                  <Input id="name" {...register('name', { required: t('common:form.requiredField') })} />
                </Field>
              </FieldGroup>
            </Fieldset>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-fg">{t('userDetail.accountActive')}</p>
                <p className="text-xs text-muted-fg">
                  {isActive
                    ? t('userDetail.accountActiveOn')
                    : t('userDetail.accountActiveOff')}
                </p>
              </div>
              {/* eslint-disable-next-line no-restricted-syntax -- RHF register() bound checkbox; Headless UI Checkbox onChange(boolean) is incompatible with RHF register()'s event handler */}
              <input
                type="checkbox"
                aria-label={t('userDetail.accountActiveAriaLabel')}
                className="h-4 w-4"
                {...register('isAccountActive')}
              />
            </div>
            <EditsOf query={query}>
              <SaveButton
                type="submit"
                disabled={updateUser.isPending || !formState.isDirty}
              >
                {updateUser.isPending ? t('userDetail.saving') : t('userDetail.saveChanges')}
              </SaveButton>
            </EditsOf>
          </form>
          {/* Outside the form: what the dialog submits would reach it. */}
          {isSuperAdmin && leftAlone?.userId === user.userId && (leftAlone.unreadable || leftAlone.organizationIds.length > 0) && (
            <div className="mt-4">
              {leftAlone.unreadable ? <Banner intent="warning">{t('closeAdministrator.unreadable')}</Banner> : <CloseAdministrator user={user} organizationIds={leftAlone.organizationIds} />}
            </div>
          )}
        </div>
      </div>

      {/* ── Link to set a password (D35) ── */}
      <div className="rounded-lg border border-border bg-bg shadow-sm">
        <div className="p-6">
          <h3 className="text-lg font-semibold leading-none tracking-tight">{t('userDetail.passwordLink.title')}</h3>
          <p className="mt-1 text-sm text-muted-fg">{t(user.hasOwnPassword ? 'userDetail.passwordLink.alreadySet' : 'userDetail.passwordLink.description')}</p>
        </div>
        {!user.hasOwnPassword && (
          <div className="p-6 pt-0">
            {/* The link does not work for a deactivated account. */}
            <SecondaryButton type="button" onClick={() => void onSendLink()} disabled={sendLink.isPending || !user.isAccountActive}>
              {sendLink.isPending ? t('userDetail.passwordLink.sending') : t('userDetail.passwordLink.send')}
            </SecondaryButton>
          </div>
        )}
      </div>

      <PlatformRoleSection userId={user.userId} memberships={user.memberships} />
    </div>
  );
}
