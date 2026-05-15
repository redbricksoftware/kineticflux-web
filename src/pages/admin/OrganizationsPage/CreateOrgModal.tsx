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
import { useCreateOrg } from '@/api/organizations/useCreateOrg';
import { useAlertStore } from '@/stores/alertStore';

interface CreateOrgForm {
  name: string;
  slug: string;
}

export interface CreateOrgModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateOrgModal(props: CreateOrgModalProps) {
  if (!props.open) return null;
  return <CreateOrgModalInner key="open" {...props} />;
}

function CreateOrgModalInner({ open, onOpenChange }: CreateOrgModalProps) {
  const { t } = useTranslation('admin');
  const createOrg = useCreateOrg();
  const pushAlert = useAlertStore((s) => s.push);
  const [serverError, setServerError] = useState<string | null>(null);

  const formSchema = z.object({
    name: z.string().min(1, t('common:form.requiredField')),
    // Slug is optional; if provided it must be lowercase, hyphenated.
    slug: z
      .string()
      .optional()
      .refine((s) => !s || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s), {
        message: t('orgs.create.slugValidation'),
      }),
  });

  const { register, handleSubmit, formState } = useForm<CreateOrgForm>({
    defaultValues: { name: '', slug: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? t('orgs.create.invalidForm'));
      return;
    }
    try {
      await createOrg.mutateAsync({
        name: parsed.data.name,
        slug: parsed.data.slug || undefined,
      });
      pushAlert({ variant: 'success', title: t('orgs.create.created') });
      onOpenChange(false);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number; data?: { message?: string } } })
        ?.response;
      setServerError(status?.data?.message ?? t('orgs.create.couldNotCreate'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('organizations.create.title')}</DialogTitle>
          <DialogDescription>
            {t('orgs.create.description')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="org-name">{t('orgs.create.nameLabel')}</Label>
            <Input id="org-name" autoComplete="off" {...register('name', { required: t('common:form.requiredField') })} />
            {formState.errors.name && (
              <p className="text-xs text-red-700">{formState.errors.name.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-slug">{t('orgs.create.slugLabel')}</Label>
            <Input
              id="org-slug"
              autoComplete="off"
              placeholder={t('orgs.create.slugPlaceholder')}
              {...register('slug')}
            />
            {formState.errors.slug && (
              <p className="text-xs text-red-700">{formState.errors.slug.message}</p>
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
              disabled={createOrg.isPending}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" disabled={createOrg.isPending}>
              {createOrg.isPending ? t('orgs.create.creating') : t('orgs.create.createButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
