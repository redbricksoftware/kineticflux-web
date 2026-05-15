import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAddUser } from '@/api/admin-users/useAddUser';
import { useAlertStore } from '@/stores/alertStore';

interface AddUserForm {
  emailOrUserName: string;
  name: string;
  temporaryPassword: string;
}

const formSchema = z.object({
  emailOrUserName: z
    .string()
    .min(1, 'Required')
    .refine((s) => s.includes('@') || s.length >= 3, {
      message: 'Enter an email or username (≥3 chars)',
    }),
  name: z.string().min(1, 'Required'),
  temporaryPassword: z.string().min(8, 'Must be at least 8 characters'),
});

export interface AddUserModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddUserModal(props: AddUserModalProps) {
  // Re-mount the inner component each time it opens so the form starts
  // with pristine state (no stale values, no stale server error).
  if (!props.open) return null;
  return <AddUserModalInner key="open" {...props} />;
}

function AddUserModalInner({ open, onOpenChange }: AddUserModalProps) {
  const { t } = useTranslation('admin');
  const addUser = useAddUser();
  const pushAlert = useAlertStore((s) => s.push);
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, formState } = useForm<AddUserForm>({
    defaultValues: { emailOrUserName: '', name: '', temporaryPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? t('users.addUser.invalidForm'));
      return;
    }
    try {
      await addUser.mutateAsync(parsed.data);
      pushAlert({ variant: 'success', title: t('users.addUser.created') });
      onOpenChange(false);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (status?.status === 409) setServerError(status.data?.message ?? t('users.addUser.emailAlreadyInUse'));
      else setServerError(status?.data?.message ?? t('users.addUser.couldNotCreate'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('users.addUser.title')}</DialogTitle>
          <DialogDescription>
            {t('users.addUser.description')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="emailOrUserName">{t('users.addUser.emailOrUsernameLabel')}</Label>
            <Input
              id="emailOrUserName"
              autoComplete="off"
              {...register('emailOrUserName', { required: t('common:form.requiredField') })}
            />
            {formState.errors.emailOrUserName && (
              <p className="text-xs text-red-700">{formState.errors.emailOrUserName.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="add-user-name">{t('users.addUser.nameLabel')}</Label>
            <Input
              id="add-user-name"
              autoComplete="off"
              {...register('name', { required: t('common:form.requiredField') })}
            />
            {formState.errors.name && (
              <p className="text-xs text-red-700">{formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="temporaryPassword">{t('users.addUser.tempPasswordLabel')}</Label>
            <Input
              id="temporaryPassword"
              type="password"
              autoComplete="new-password"
              {...register('temporaryPassword', { required: t('common:form.requiredField'), minLength: 8 })}
            />
            {formState.errors.temporaryPassword && (
              <p className="text-xs text-red-700">
                {formState.errors.temporaryPassword.message ?? t('common:form.requiredField')}
              </p>
            )}
          </div>
          {serverError && (
            <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
              {serverError}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={addUser.isPending}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" disabled={addUser.isPending}>
              {addUser.isPending ? t('users.addUser.creating') : t('users.addUser.createButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
