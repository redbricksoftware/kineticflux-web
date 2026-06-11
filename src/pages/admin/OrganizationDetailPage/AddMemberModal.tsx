import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import {
  FormDialog,
  CancelButton,
  PrimaryButton,
  Input,
  Select,
  Field,
  Label,
  Banner,
} from '@/components/ui';
import { useListUsers } from '@/api/admin-users/useListUsers';
import { useAddMember } from '@/api/memberships/useAddMember';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import type { AdminUserSummary } from '@/api/admin-users/types';

export interface AddMemberModalProps {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddMemberModal(props: AddMemberModalProps) {
  if (!props.open) return null;
  return <AddMemberModalInner key="open" {...props} />;
}

function AddMemberModalInner({ orgId, open, onOpenChange }: AddMemberModalProps) {
  const { t } = useTranslation(['admin', 'errors']);
  const addMember = useAddMember(orgId);
  const pushAlert = useAlertStore((s) => s.push);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserSummary | null>(null);
  const [role, setRole] = useState<RoleENUM>(RoleENUM.VIEWER);
  const [serverError, setServerError] = useState<string | null>(null);

  const ORG_ROLE_OPTIONS: { value: RoleENUM; label: string }[] = [
    { value: RoleENUM.VIEWER, label: 'Viewer' },
    { value: RoleENUM.MEMBER, label: 'Member' },
    { value: RoleENUM.OPERATOR, label: 'Operator' },
    { value: RoleENUM.ADMIN, label: 'Admin' },
    { value: RoleENUM.OWNER, label: 'Owner' },
  ];

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: usersData } = useListUsers({
    search: debouncedSearch || undefined,
    page: 1,
    pageSize: 10,
  });

  const candidates = useMemo(() => usersData?.items ?? [], [usersData]);

  async function onSubmit() {
    setServerError(null);
    if (!selectedUser) {
      setServerError(t('members.pickUser'));
      return;
    }
    try {
      await addMember.mutateAsync({ userId: selectedUser.userId, roleENUM: role });
      pushAlert({ variant: 'success', title: t('members.added') });
      onOpenChange(false);
    } catch (e: unknown) {
      // Use the shared messageFor helper so 5xx bodies are never echoed verbatim
      // and the message is localized (web-30-F1).
      setServerError(messageFor(e, t));
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('members.addMember')}
      description={t('members.addMember.description')}
      size="lg"
      footer={
        <>
          <CancelButton
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={addMember.isPending}
          >
            {t('common:actions.cancel')}
          </CancelButton>
          <PrimaryButton
            type="button"
            onClick={() => void onSubmit()}
            disabled={addMember.isPending || !selectedUser}
          >
            {addMember.isPending ? t('members.adding') : t('members.addMember')}
          </PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <Field>
          <Label htmlFor="member-search">{t('members.userLabel')}</Label>
          <Input
            id="member-search"
            autoComplete="off"
            placeholder={t('members.searchPlaceholder')}
            value={selectedUser ? selectedUser.emailOrUserName : searchInput}
            onChange={(e) => {
              setSelectedUser(null);
              setSearchInput(e.target.value);
            }}
          />
          {!selectedUser && debouncedSearch && candidates.length > 0 && (
            <ul className="max-h-48 overflow-y-auto rounded-md border border-border bg-bg">
              {candidates.map((u) => (
                <li key={u.userId}>
                  {/* eslint-disable-next-line no-restricted-syntax -- listbox option item (role="option" equivalent); no Catalyst intent equivalent for inline picker rows */}
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => {
                      setSelectedUser(u);
                      setSearchInput('');
                    }}
                  >
                    <span className="font-medium text-fg">{u.name}</span>
                    <span className="text-xs text-muted-fg">{u.emailOrUserName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!selectedUser && debouncedSearch && candidates.length === 0 && (
            <p className="text-xs text-muted-fg">{t('members.noUsersMatch')}</p>
          )}
        </Field>
        <Field>
          <Label htmlFor="member-role">{t('members.roleLabel')}</Label>
          <Select
            id="member-role"
            value={role}
            onChange={(e) => setRole(e.target.value as RoleENUM)}
          >
            {ORG_ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
        {serverError && (
          <div role="alert">
            <Banner intent="danger">{serverError}</Banner>
          </div>
        )}
      </div>
    </FormDialog>
  );
}
