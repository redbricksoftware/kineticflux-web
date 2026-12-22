import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Banner,
  CancelButton,
  Description,
  ErrorMessage,
  Field,
  FormDialog,
  Input,
  Label,
  SaveButton,
  SecondaryButton,
} from '@/components/ui';
import { useListMemberships } from '@/api/memberships/useListMemberships';
import { useNameFirstOwner } from '@/api/organizations/useNameFirstOwner';
import { EMAIL_PATTERN } from '@/lib/email';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

/**
 * For an organization without an owner or admin: says so and names the first one.
 * Only for SUPER_ADMIN, whom svc lets do this. Not even they can grant the role
 * in the usual way, because it carries the vault keys (SVC-SEC-002).
 */
export function FirstOwner({ orgId }: { orgId: string }) {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState(false);
  // By role, because the list comes in pages. A removed owner counts too, as in svc's rule.
  const owners = useListMemberships({ orgId, role: RoleENUM.OWNER, pageSize: 1 });
  const admins = useListMemberships({ orgId, role: RoleENUM.ADMIN, pageSize: 1 });
  if (owners.data?.total !== 0 || admins.data?.total !== 0) return null;

  return (
    <>
      <Banner intent="warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {t('firstOwner.missing')}
          <SecondaryButton type="button" onClick={() => setOpen(true)}>
            {t('firstOwner.nameButton')}
          </SecondaryButton>
        </div>
      </Banner>
      {open && <FirstOwnerDialog orgId={orgId} onClose={() => setOpen(false)} />}
    </>
  );
}

function FirstOwnerDialog({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const nameFirstOwner = useNameFirstOwner(orgId);
  const pushAlert = useAlertStore((s) => s.push);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({ defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const email = values.email.trim();
    try {
      await nameFirstOwner.mutateAsync(email);
      pushAlert({ variant: 'success', title: t('firstOwner.named', { email }) });
      onClose();
    } catch (e: unknown) {
      setServerError(messageFor(e, t));
    }
  });

  return (
    <FormDialog
      open
      onClose={onClose}
      title={t('firstOwner.title')}
      description={t('firstOwner.description')}
      size="lg"
      footer={
        <>
          <CancelButton type="button" onClick={onClose} disabled={nameFirstOwner.isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton form="first-owner-form" disabled={nameFirstOwner.isPending}>
            {nameFirstOwner.isPending ? t('firstOwner.submitting') : t('firstOwner.submit')}
          </SaveButton>
        </>
      }
    >
      <form id="first-owner-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field>
          <Label>{t('firstOwner.emailLabel')}</Label>
          <Input
            type="email"
            autoComplete="off"
            invalid={!!formState.errors.email}
            {...register('email', {
              required: t('common:form.requiredField'),
              pattern: { value: EMAIL_PATTERN, message: t('firstOwner.invalidEmail') },
            })}
          />
          <Description>{t('firstOwner.emailHelp')}</Description>
          {formState.errors.email && <ErrorMessage>{formState.errors.email.message}</ErrorMessage>}
        </Field>
        {serverError && (
          <div role="alert">
            <Banner intent="danger">{serverError}</Banner>
          </div>
        )}
      </form>
    </FormDialog>
  );
}
