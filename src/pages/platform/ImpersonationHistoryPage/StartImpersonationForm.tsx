import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageFor } from '@/lib/httpError';
import { LookupCombobox } from '@/components/common/LookupCombobox';
import { useStartImpersonation } from '@/api/platform/useStartImpersonation';
import {
  useLookupOrgs,
  useLookupUserMemberships,
  useLookupUsers,
} from '@/api/platform/usePlatformLookup';
import {
  FormDialog,
  PrimaryButton,
  CancelButton,
  Field,
  Label,
  Input,
  Textarea,
  Banner,
} from '@/components/ui';

export interface ImpersonationTargetUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  primaryOrgId: string | null;
  primaryOrgName: string | null;
  orgMembershipCount: number;
}

export interface ImpersonationTargetOrg {
  organizationId: string;
  name: string;
  externalOrgId: string | null;
}

export interface StartImpersonationFormProps {
  open: boolean;
  onClose: () => void;
  /** Pre-selected user (e.g., from /platform/flows row Impersonate action). */
  prefilledUser?: ImpersonationTargetUser | null;
  /** Pre-selected org (e.g., from /platform/flows row Impersonate action). */
  prefilledOrg?: ImpersonationTargetOrg | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UserComboItem {
  id: string;
  primary: string;
  secondary?: string | null;
  raw: ImpersonationTargetUser;
}

interface OrgComboItem {
  id: string;
  primary: string;
  secondary?: string | null;
  raw: ImpersonationTargetOrg;
}

function useUserComboQuery(q: string) {
  const result = useLookupUsers(q);
  return useMemo(
    () => ({
      data: result.data
        ? {
            items: result.data.items.map((u): UserComboItem => ({
              id: u.userId,
              primary: u.name && u.name !== u.emailOrUserName ? `${u.name} (${u.emailOrUserName})` : u.emailOrUserName,
              secondary: u.primaryOrgName ? u.primaryOrgName : null,
              raw: u,
            })),
          }
        : undefined,
      isFetching: result.isFetching,
    }),
    [result.data, result.isFetching],
  );
}

function useOrgComboQuery(q: string) {
  const result = useLookupOrgs(q);
  return useMemo(
    () => ({
      data: result.data
        ? {
            items: result.data.items.map((o): OrgComboItem => ({
              id: o.organizationId,
              primary: o.name,
              secondary: o.externalOrgId,
              raw: o,
            })),
          }
        : undefined,
      isFetching: result.isFetching,
    }),
    [result.data, result.isFetching],
  );
}

export function StartImpersonationForm(props: StartImpersonationFormProps) {
  const { t } = useTranslation('platform');
  const [selectedUser, setSelectedUser] = useState<UserComboItem | null>(null);
  const [selectedOrg, setSelectedOrg] = useState<OrgComboItem | null>(null);
  const [reason, setReason] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [rawUserId, setRawUserId] = useState('');
  const [rawOrgId, setRawOrgId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const start = useStartImpersonation();

  // Reset the form when it (re)opens or the prefill changes. Adjust during
  // render (not an effect): tracking the last-synced inputs makes it converge.
  const [synced, setSynced] = useState<{
    open: boolean;
    user: typeof props.prefilledUser;
    org: typeof props.prefilledOrg;
  } | null>(null);
  if (
    !synced ||
    props.open !== synced.open ||
    props.prefilledUser !== synced.user ||
    props.prefilledOrg !== synced.org
  ) {
    setSynced({ open: props.open, user: props.prefilledUser, org: props.prefilledOrg });
    if (props.open) {
      setSelectedUser(
        props.prefilledUser
          ? {
              id: props.prefilledUser.userId,
              primary: props.prefilledUser.name && props.prefilledUser.name !== props.prefilledUser.emailOrUserName
                ? `${props.prefilledUser.name} (${props.prefilledUser.emailOrUserName})`
                : props.prefilledUser.emailOrUserName,
              secondary: props.prefilledUser.primaryOrgName ?? null,
              raw: props.prefilledUser,
            }
          : null,
      );
      setSelectedOrg(
        props.prefilledOrg
          ? {
              id: props.prefilledOrg.organizationId,
              primary: props.prefilledOrg.name,
              secondary: props.prefilledOrg.externalOrgId,
              raw: props.prefilledOrg,
            }
          : null,
      );
      setReason('');
      setRawUserId('');
      setRawOrgId('');
      setError(null);
      setAdvancedOpen(false);
    }
  }

  // When a user is picked and no org is chosen yet, auto-fill from their primary
  // org (derive during render). Converges once selectedOrg is set.
  if (selectedUser && !selectedOrg && selectedUser.raw.primaryOrgId && selectedUser.raw.primaryOrgName) {
    setSelectedOrg({
      id: selectedUser.raw.primaryOrgId,
      primary: selectedUser.raw.primaryOrgName,
      secondary: null,
      raw: {
        organizationId: selectedUser.raw.primaryOrgId,
        name: selectedUser.raw.primaryOrgName,
        externalOrgId: null,
      },
    });
  }

  // When a user with multiple memberships is selected, surface their membership list so the operator can confirm/switch.
  const memberships = useLookupUserMemberships(
    selectedUser && selectedUser.raw.orgMembershipCount > 1 ? selectedUser.raw.userId : null,
  );

  const targetUserId = (advancedOpen ? rawUserId.trim() : selectedUser?.raw.userId ?? '').trim();
  const targetOrgId = (advancedOpen ? rawOrgId.trim() : selectedOrg?.raw.organizationId ?? '').trim();
  const userValid = UUID_RE.test(targetUserId);
  const orgValid = UUID_RE.test(targetOrgId);
  const reasonValid = reason.length >= 10 && reason.length <= 500;
  const canSubmit = userValid && orgValid && reasonValid && !start.isPending;

  async function onSubmit() {
    setError(null);
    try {
      await start.mutateAsync({ targetUserId, targetOrgId, reason });
      setSelectedUser(null);
      setSelectedOrg(null);
      setReason('');
      setRawUserId('');
      setRawOrgId('');
      props.onClose();
      window.location.assign('/home');
    } catch (e) {
      const code = (e as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'TARGET_IS_PLATFORM_ADMIN') setError(t('impersonation.errors.targetIsPlatformAdmin'));
      else if (code === 'TARGET_NOT_IN_ORG') setError(t('impersonation.errors.targetNotInOrg'));
      else setError(messageFor(e, t));
    }
  }

  return (
    <FormDialog
      open={props.open}
      onClose={props.onClose}
      title={t('impersonation.startForm.title')}
      description={t('impersonation.startForm.intro')}
      size="lg"
      footer={
        <>
          <CancelButton onClick={props.onClose}>
            {t('impersonation.start.cancel')}
          </CancelButton>
          <PrimaryButton
            type="button"
            disabled={!canSubmit}
            onClick={onSubmit}
          >
            {t('impersonation.start.submit')}
          </PrimaryButton>
        </>
      }
    >
      {!advancedOpen && (
        <>
          <div className="mb-3">
            <LookupCombobox<UserComboItem>
              label={t('impersonation.startForm.userPickerLabel')}
              placeholder={t('impersonation.startForm.userPickerPlaceholder')}
              value={selectedUser}
              onSelect={(u) => {
                setSelectedUser(u);
                // Clearing the user also clears any auto-derived org so the form resets cleanly.
                if (!u) setSelectedOrg(null);
              }}
              useQuery={useUserComboQuery}
              disabled={start.isPending}
            />
          </div>

          <div className="mb-1">
            <LookupCombobox<OrgComboItem>
              label={t('impersonation.startForm.orgPickerLabel')}
              placeholder={t('impersonation.startForm.orgPickerPlaceholder')}
              value={selectedOrg}
              onSelect={setSelectedOrg}
              useQuery={useOrgComboQuery}
              disabled={start.isPending}
            />
          </div>

          {selectedUser && selectedUser.raw.orgMembershipCount > 1 && memberships.data && memberships.data.items.length > 0 && (
            <div className="mb-3 text-xs text-zinc-600 dark:text-zinc-400">
              <div className="font-medium text-zinc-700 mb-1 dark:text-zinc-300">
                {t('impersonation.startForm.userMembershipsHeader', { count: selectedUser.raw.orgMembershipCount })}
              </div>
              <ul className="flex flex-wrap gap-1">
                {memberships.data.items.map((m) => (
                  <li key={m.organizationId}>
                    {/* Raw <button> kept: aria-pressed toggle chip — no intent button maps to selected/unselected chip pattern. */}
                    {/* eslint-disable-next-line no-restricted-syntax */}
                    <button
                      type="button"
                      aria-pressed={selectedOrg?.raw.organizationId === m.organizationId}
                      className={`px-2 py-0.5 rounded border ${selectedOrg?.raw.organizationId === m.organizationId ? 'bg-amber-100 border-amber-400 dark:bg-amber-900/30 dark:border-amber-600' : 'bg-white hover:bg-zinc-50 dark:bg-zinc-900 dark:hover:bg-zinc-800'}`}
                      onClick={() =>
                        setSelectedOrg({
                          id: m.organizationId,
                          primary: m.name,
                          secondary: m.externalOrgId,
                          raw: { organizationId: m.organizationId, name: m.name, externalOrgId: m.externalOrgId },
                        })
                      }
                    >
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Raw <button> kept: inline text-link toggle with no destructive/primary intent — CancelButton would wrongly imply dismiss. */}
          {/* eslint-disable-next-line no-restricted-syntax */}
          <button
            type="button"
            className="text-xs text-blue-600 hover:underline mb-3 dark:text-blue-400"
            onClick={() => setAdvancedOpen(true)}
          >
            {t('impersonation.startForm.advancedToggleOpen')}
          </button>
        </>
      )}

      {advancedOpen && (
        <>
          <Field>
            <Label>{t('impersonation.startForm.targetUserIdLabel')}</Label>
            <Input
              className={rawUserId && !userValid ? 'border-red-500' : ''}
              placeholder="00000000-0000-0000-0000-000000000000"
              value={rawUserId}
              onChange={(e) => setRawUserId(e.target.value)}
              invalid={!!(rawUserId && !userValid)}
            />
          </Field>

          <Field className="mt-3">
            <Label>{t('impersonation.startForm.targetOrgIdLabel')}</Label>
            <Input
              className={rawOrgId && !orgValid ? 'border-red-500' : ''}
              placeholder="00000000-0000-0000-0000-000000000000"
              value={rawOrgId}
              onChange={(e) => setRawOrgId(e.target.value)}
              invalid={!!(rawOrgId && !orgValid)}
            />
          </Field>

          {/* Raw <button> kept: inline text-link toggle — same pattern as advancedToggleOpen above. */}
          {/* eslint-disable-next-line no-restricted-syntax */}
          <button
            type="button"
            className="text-xs text-blue-600 hover:underline mb-3 mt-2 dark:text-blue-400"
            onClick={() => setAdvancedOpen(false)}
          >
            {t('impersonation.startForm.advancedToggleClose')}
          </button>
        </>
      )}

      <Field className="mt-3">
        <Label>{t('impersonation.start.reasonLabel')}</Label>
        <Textarea
          placeholder={t('impersonation.start.reasonPlaceholder')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          maxLength={500}
        />
        <div className="text-xs text-zinc-500 mt-1">{reason.length}/500</div>
      </Field>

      {error && (
        <Banner intent="danger" role="alert" className="mt-3">
          {error}
        </Banner>
      )}
    </FormDialog>
  );
}
