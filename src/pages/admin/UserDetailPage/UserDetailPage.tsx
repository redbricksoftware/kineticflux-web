import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useGetUser } from '@/api/admin-users/useGetUser';
import { useUpdateUser } from '@/api/admin-users/useUpdateUser';
import { useAlertStore } from '@/stores/alertStore';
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
  const { data: user, isLoading, isError } = useGetUser(userId);
  const updateUser = useUpdateUser(userId ?? '');
  const pushAlert = useAlertStore((s) => s.push);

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
      pushAlert({ variant: 'success', title: t('userDetail.updated') });
    } catch {
      pushAlert({ variant: 'error', title: t('userDetail.couldNotUpdate') });
    }
  });

  if (isLoading) {
    return <div className="p-6 text-sm text-muted-fg">{t('userDetail.loading')}</div>;
  }
  if (isError || !user) {
    return (
      <div className="space-y-4 p-6">
        <Link to="/admin/users" className="text-sm text-muted-fg hover:text-fg">
          {t('userDetail.backToUsers')}
        </Link>
        <p className="text-sm text-muted-fg">{t('userDetail.couldNotLoad')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <nav className="text-xs text-muted-fg">
        <Link to="/admin/users" className="hover:text-fg">
          {t('users.page.title')}
        </Link>
        <span className="mx-1">/</span>
        <span className="text-fg">{user.name}</span>
      </nav>

      <div className="flex items-center gap-3">
        <Avatar className="h-12 w-12">
          <AvatarFallback>{initials(user.name)}</AvatarFallback>
        </Avatar>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{user.name}</h1>
          <p className="text-sm text-muted-fg">{user.emailOrUserName}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('userDetail.profile.title')}</CardTitle>
          <CardDescription>{t('userDetail.profile.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{t('userDetail.emailLabel')}</Label>
              <Input id="email" value={user.emailOrUserName} disabled readOnly />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">{t('userDetail.nameLabel')}</Label>
              <Input id="name" {...register('name', { required: t('common:form.requiredField') })} />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-fg">{t('userDetail.accountActive')}</p>
                <p className="text-xs text-muted-fg">
                  {isActive
                    ? t('userDetail.accountActiveOn')
                    : t('userDetail.accountActiveOff')}
                </p>
              </div>
              <input
                type="checkbox"
                aria-label={t('userDetail.accountActiveAriaLabel')}
                className="h-4 w-4"
                {...register('isAccountActive')}
              />
            </div>
            <Button
              type="submit"
              disabled={updateUser.isPending || !formState.isDirty}
            >
              {updateUser.isPending ? t('userDetail.saving') : t('userDetail.saveChanges')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <PlatformRoleSection userId={user.userId} memberships={user.memberships} />
    </div>
  );
}
