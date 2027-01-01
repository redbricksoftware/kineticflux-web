import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  Banner,
  CancelButton,
  Description,
  Field,
  FormDialog,
  Input,
  Label,
  PrimaryButton,
  Select,
} from '@/components/ui';
import { useCreateOrganizationInvitation } from '@/api/invitations/useOrganizationInvitations';
import type { OrganizationInvitationMutationResponse } from '@/api/invitations/types';
import { defaultRoleOf } from './defaultRole';

export interface InviteMemberModalProps {
  orgId: string;
  open: boolean;
  grantableRoles: RoleENUM[];
  mailSetUp: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (result: OrganizationInvitationMutationResponse) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InviteMemberModal({
  orgId,
  open,
  grantableRoles,
  mailSetUp,
  onOpenChange,
  onCreated,
}: InviteMemberModalProps) {
  const { t } = useTranslation(['admin', 'common']);
  const createInvitation = useCreateOrganizationInvitation(orgId);

  const [email, setEmail] = useState('');
  const [roleENUM, setRoleENUM] = useState<RoleENUM | ''>(defaultRoleOf(grantableRoles));
  const [emailError, setEmailError] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setEmail('');
      setRoleENUM(defaultRoleOf(grantableRoles));
      setEmailError(null);
    }
  }

  const effectiveRole: RoleENUM | '' =
    roleENUM && grantableRoles.includes(roleENUM) ? roleENUM : defaultRoleOf(grantableRoles);
  const canSubmit = mailSetUp && effectiveRole !== '' && !createInvitation.isPending;

  async function handleSubmit() {
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError(t('admin:invitations.modal.emailRequired'));
      return;
    }
    if (!effectiveRole || !mailSetUp) return;
    setEmailError(null);
    try {
      const result = await createInvitation.mutateAsync({
        email: trimmed,
        roleENUM: effectiveRole,
      });
      onCreated(result);
      onOpenChange(false);
    } catch {
      // Global MutationCache.onError surfaces server refusals (409/422/429/403).
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('admin:invitations.modal.title')}
      description={t('admin:invitations.modal.description')}
      size="md"
      footer={
        <>
          <CancelButton type="button" onClick={() => onOpenChange(false)} disabled={createInvitation.isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <PrimaryButton
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
          >
            {createInvitation.isPending
              ? t('admin:invitations.modal.sending')
              : t('admin:invitations.modal.submit')}
          </PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        {!mailSetUp && (
          <Banner intent="warning" role="status">
            {t('admin:invitations.mailNotSetUp')}
          </Banner>
        )}

        <Field>
          <Label htmlFor="invite-email">{t('admin:invitations.modal.emailLabel')}</Label>
          <Input
            id="invite-email"
            type="email"
            autoComplete="off"
            placeholder={t('admin:invitations.modal.emailPlaceholder')}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(null);
            }}
            aria-invalid={emailError ? 'true' : undefined}
          />
          {emailError && (
            <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">
              {emailError}
            </p>
          )}
        </Field>

        <Field>
          <Label htmlFor="invite-role">{t('admin:invitations.modal.roleLabel')}</Label>
          {grantableRoles.length === 0 ? (
            <p className="text-sm text-muted-fg">{t('admin:invitations.modal.noGrantableRoles')}</p>
          ) : (
            <>
              <Select
                id="invite-role"
                value={effectiveRole}
                onChange={(e) => setRoleENUM(e.target.value as RoleENUM)}
              >
                {grantableRoles.map((role) => (
                  <option key={role} value={role}>
                    {t(`admin:orgRole.${role}`)}
                  </option>
                ))}
              </Select>
              {effectiveRole && (
                <Description>
                  {t(`admin:orgRoleDescription.${effectiveRole}`)}
                </Description>
              )}
            </>
          )}
        </Field>
      </div>
    </FormDialog>
  );
}
