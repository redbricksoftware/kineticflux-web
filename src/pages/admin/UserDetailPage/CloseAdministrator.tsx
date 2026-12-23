import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  AppLink,
  Banner,
  CancelButton,
  DeleteButton,
  Description,
  ErrorMessage,
  Field,
  FormDialog,
  Input,
  Label,
  SecondaryButton,
  Textarea,
} from '@/components/ui';
import type { AdminUserDetail, MachineAccess } from '@/api/admin-users/types';
import { areOrganizationsUnreadable, organizationOfRefusedOwner, organizationsLeftAlone, organizationsNotLeftAlone, useCloseAdministrator } from '@/api/admin-users/useCloseAdministrator';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { EMAIL_PATTERN } from '@/lib/email';
import { isAnswerLost, messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';

/** As svc limits it. */
const REASON = { min: 10, max: 1000 };

interface Form {
  reason: string;
  /** By organization. */
  emails: Record<string, string>;
}

/**
 * The way out when svc refuses to close an account because it is the last administrator or owner of
 * `organizationIds`: a super admin names a new owner for each of them (D43).
 */
export function CloseAdministrator({ user, organizationIds }: { user: AdminUserDetail; organizationIds: string[] }) {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState(false);
  return (
    <>
      {user.isAccountActive && (
        <Banner intent="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {t('closeAdministrator.offer')}
            <SecondaryButton type="button" onClick={() => setOpen(true)}>
              {t('closeAdministrator.open')}
            </SecondaryButton>
          </div>
        </Banner>
      )}
      {open && <CloseAdministratorDialog user={user} organizationIds={organizationIds} onClose={() => setOpen(false)} />}
    </>
  );
}

function CloseAdministratorDialog({ user, organizationIds, onClose }: { user: AdminUserDetail; organizationIds: string[]; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const close = useCloseAdministrator(user.userId);
  const pushAlert = useAlertStore((s) => s.push);
  // svc has the last word on which organizations need an owner: others may have changed since.
  const [needed, setNeeded] = useState(organizationIds);
  const [serverError, setServerError] = useState<string | null>(null);
  const [stillWorks, setStillWorks] = useState<MachineAccess[]>([]);
  const { register, handleSubmit, setError, formState } = useForm<Form>({ defaultValues: { reason: '', emails: {} } });

  const onSubmit = handleSubmit(async ({ reason, emails }) => {
    setServerError(null);
    try {
      const { told, notTold, machineAccess = [] } = await close.mutateAsync({
        reason: reason.trim(),
        newOwners: needed.map((organizationId) => ({ organizationId, email: emails[organizationId]!.trim() })),
      });
      pushAlert({
        ...(notTold > 0 ? { variant: 'warning', description: t('closeAdministrator.notTold', { count: notTold }), ttl: null } : { variant: 'success', description: t('closeAdministrator.told', { count: told }) }),
        title: t('closeAdministrator.done', { name: user.name }),
      });
      if (machineAccess.length > 0) setStillWorks(machineAccess);
      else onClose();
    } catch (e: unknown) {
      const refusedFor = organizationOfRefusedOwner(e);
      if (refusedFor !== undefined && needed.includes(refusedFor)) setError(`emails.${refusedFor}`, { message: messageFor(e, t) }, { shouldFocus: true });
      else setServerError(refused(e));
    }
  });

  /** What to say. What was typed for the other organizations stays. */
  function refused(e: unknown): string {
    if (areOrganizationsUnreadable(e)) {
      setNeeded([]);
      return t('closeAdministrator.unreadable');
    }
    const more = organizationsLeftAlone(e);
    if (more.length > 0) {
      setNeeded([...new Set([...needed, ...more])]);
      return t('closeAdministrator.moreNeeded');
    }
    const fewer = organizationsNotLeftAlone(e);
    if (fewer.length > 0) {
      const left = needed.filter((id) => !fewer.includes(id));
      setNeeded(left);
      return t(left.length > 0 ? 'closeAdministrator.fewerNeeded' : 'closeAdministrator.noneNeeded');
    }
    return isAnswerLost(e) ? t('closeAdministrator.answerLost') : messageFor(e, t);
  }

  // Closed, or no answer came, but it was done.
  if (stillWorks.length > 0 || (!user.isAccountActive && serverError !== null)) {
    return (
      <FormDialog
        open
        onClose={onClose}
        title={t(stillWorks.length > 0 ? 'closeAdministrator.done' : 'closeAdministrator.title', { name: user.name })}
        footer={<CancelButton type="button" onClick={onClose}>{t('common:actions.close')}</CancelButton>}
      >
        {stillWorks.length > 0 ? <StillWorks access={stillWorks} /> : <p role="status" className="text-sm">{t('closeAdministrator.doneAfterAll')}</p>}
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open
      // Not before the answer: what svc refuses would be said nowhere (web-925-01).
      onClose={close.isPending ? () => {} : onClose}
      title={t('closeAdministrator.title', { name: user.name })}
      description={t('closeAdministrator.description')}
      size="lg"
      footer={
        <>
          <CancelButton type="button" onClick={onClose} disabled={close.isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <DeleteButton type="submit" form="close-administrator-form" disabled={close.isPending || needed.length === 0}>
            {close.isPending ? t('closeAdministrator.submitting') : t('closeAdministrator.submit')}
          </DeleteButton>
        </>
      }
    >
      <form id="close-administrator-form" onSubmit={(e) => void onSubmit(e)} className="space-y-4" noValidate>
        {needed.map((organizationId) => (
          <Field key={organizationId}>
            <Label>
              <NewOwnerOf organizationId={organizationId} />
            </Label>
            <Input
              type="email"
              autoComplete="off"
              maxLength={254}
              invalid={!!formState.errors.emails?.[organizationId]}
              {...register(`emails.${organizationId}`, {
                required: t('common:form.requiredField'),
                pattern: { value: EMAIL_PATTERN, message: t('firstOwner.invalidEmail') },
              })}
            />
            <Description>{t('firstOwner.emailHelp')}</Description>
            {formState.errors.emails?.[organizationId] && <ErrorMessage>{formState.errors.emails[organizationId].message}</ErrorMessage>}
          </Field>
        ))}
        <Field>
          <Label>{t('closeAdministrator.reasonLabel')}</Label>
          <Textarea
            rows={3}
            maxLength={REASON.max}
            invalid={!!formState.errors.reason}
            {...register('reason', { validate: (v) => v.trim().length >= REASON.min || t('closeAdministrator.reasonTooShort', { count: REASON.min }) })}
          />
          <Description>{t('closeAdministrator.reasonHelp')}</Description>
          {formState.errors.reason && <ErrorMessage>{formState.errors.reason.message}</ErrorMessage>}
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

const ACCESS = {
  AGENT: { page: 'agents', label: 'closeAdministrator.stillWorks.agent' },
  MCP_CLIENT: { page: 'mcp-servers', label: 'closeAdministrator.stillWorks.mcpClient' },
} as const;

/** Nothing of it was revoked: only its organization can tell what depends on it. */
function StillWorks({ access }: { access: MachineAccess[] }) {
  const { t } = useTranslation('admin');
  return (
    <div className="space-y-3 text-sm">
      <p role="status">{t('closeAdministrator.stillWorks.intro')}</p>
      <ul className="space-y-2">
        {access.map((a) => (
          <li key={`${a.kind}:${a.id}`}>
            <span className="font-medium">{a.name}</span>
            <div className="text-muted-fg">
              <OrganizationName organizationId={a.organizationId} />
              {' · '}
              <AppLink href={`/organizations/${a.organizationId}/settings/${ACCESS[a.kind].page}`}>{t(ACCESS[a.kind].label)}</AppLink>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrganizationName({ organizationId }: { organizationId: string }) {
  return useGetOrg(organizationId).data?.name ?? organizationId;
}

function NewOwnerOf({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation('admin');
  const { data } = useGetOrg(organizationId);
  return t('closeAdministrator.newOwnerLabel', { organization: data?.name ?? organizationId });
}
