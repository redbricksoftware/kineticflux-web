import { useDeferredValue, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, Search } from 'lucide-react';
import { FormDialog, Input } from '@/components/ui';
import { useListOrgs } from '@/api/organizations/useListOrgs';

interface OrgSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  /** The org currently in scope, highlighted in the list. May be null on platform-level pages. */
  currentOrgId: string | null;
}

export function OrgSwitcherModal({ open, onClose, currentOrgId }: OrgSwitcherModalProps) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);

  const PAGE_SIZE = 50;

  const { data, isLoading, isError } = useListOrgs({
    search: deferredSearch.trim() || undefined,
    pageSize: PAGE_SIZE,
    isActive: 'true',
  });

  const orgs = data?.items ?? [];
  // web-11-F4: show a hint when the result is at the page cap so the admin
  // knows to refine their search rather than assuming the list is complete.
  const isAtPageCap = !isLoading && !isError && orgs.length === PAGE_SIZE;

  function handleSelect(orgId: string): void {
    onClose();
    setSearch('');
    navigate(`/admin/organizations/${orgId}`);
  }

  return (
    <FormDialog
      open={open}
      onClose={() => {
        onClose();
        setSearch('');
      }}
      title={t('orgSwitcher.title')}
      description={t('orgSwitcher.description')}
      footer={<></>}
      size="md"
    >
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden />
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('orgSwitcher.searchPlaceholder')}
          className="pl-8"
          aria-label={t('orgSwitcher.searchPlaceholder')}
          autoFocus
        />
      </div>

      <div className="mt-3 max-h-72 overflow-y-auto" role="listbox" aria-label={t('orgSwitcher.title')}>
        {isLoading && (
          <p className="px-2 py-3 text-sm text-zinc-500">{t('orgSwitcher.loading')}</p>
        )}
        {isError && (
          <p className="px-2 py-3 text-sm text-red-600">{t('orgSwitcher.error')}</p>
        )}
        {!isLoading && !isError && orgs.length === 0 && (
          <p className="px-2 py-3 text-sm text-zinc-500">{t('orgSwitcher.empty')}</p>
        )}
        {isAtPageCap && (
          <p className="px-2 py-1 text-xs text-zinc-500">
            {t('orgSwitcher.truncated', { count: PAGE_SIZE })}
          </p>
        )}
        {!isLoading && !isError && orgs.length > 0 && (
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
