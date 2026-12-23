import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Check } from 'lucide-react';
import { FormDialog } from '@/components/ui';
import { useMyOrgs } from '@/api/organizations/useMyOrgs';
import { confirmLeaving, leaveWithoutAsking } from '@/hooks/useUnsavedChangesGuard';
import { useActiveOrgStore } from '@/stores/activeOrgStore';

interface MemberOrgSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  /** The org currently in scope, highlighted in the list. May be null on platform-level pages. */
  currentOrgId: string | null;
}

export function MemberOrgSwitcherModal({
  open,
  onClose,
  currentOrgId,
}: MemberOrgSwitcherModalProps) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const { orgs, isLoading, isError } = useMyOrgs({ enabled: open });
  const setExplicitOrgId = useActiveOrgStore((s) => s.setExplicitOrgId);

  function handleSelect(orgId: string): void {
    if (orgId === currentOrgId) {
      onClose();
      return;
    }
    // Asked here: the page loses what it has with the change of organization, before the router asks.
    if (!confirmLeaving()) return;
    setExplicitOrgId(orgId);
    onClose();
    leaveWithoutAsking(() => void navigate('/home'));
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('orgSwitcher.member.title')}
      description={t('orgSwitcher.member.description')}
      footer={<></>}
      size="md"
    >
      <div className="mt-3 max-h-72 overflow-y-auto" role="listbox" aria-label={t('orgSwitcher.member.title')}>
        {isLoading && (
          <p className="px-2 py-3 text-sm text-zinc-500">{t('orgSwitcher.loading')}</p>
        )}
        {isError && (
          <p className="px-2 py-3 text-sm text-red-600">{t('orgSwitcher.error')}</p>
        )}
        {!isLoading && !isError && orgs.length === 0 && (
          <p className="px-2 py-3 text-sm text-zinc-500">{t('orgSwitcher.empty')}</p>
        )}
        {!isLoading && orgs.length > 0 && (
          <ul className="flex flex-col">
            {orgs.map((org) => {
              const isCurrent = org.organizationId === currentOrgId;
              return (
                <li key={org.organizationId}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isCurrent}
                    onClick={() => handleSelect(org.organizationId)}
                    className="flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none dark:hover:bg-zinc-800 dark:focus:bg-zinc-800"
                  >
                    <span className="flex flex-col">
                      <span className="font-medium text-zinc-950 dark:text-white">{org.name}</span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">{org.slug}</span>
                    </span>
                    {isCurrent && (
                      <span className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <Check className="h-3.5 w-3.5" aria-hidden />
                        {t('orgSwitcher.current')}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </FormDialog>
  );
}
