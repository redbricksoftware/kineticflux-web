import { useDeferredValue, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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

  const { data, isLoading, isError } = useListOrgs({
    search: deferredSearch.trim() || undefined,
    pageSize: 50,
    isActive: 'true',
  });

  const orgs = data?.items ?? [];

  function handleSelect(orgId: string): void {
    onClose();
    setSearch('');
    navigate(`/admin/organizations/${orgId}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setSearch('');
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('orgSwitcher.title')}</DialogTitle>
          <DialogDescription>{t('orgSwitcher.description')}</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" aria-hidden />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('orgSwitcher.searchPlaceholder')}
            className="w-full rounded-md border border-border bg-bg py-2 pl-8 pr-3 text-sm text-fg outline-none focus:ring-2 focus:ring-ring"
            aria-label={t('orgSwitcher.searchPlaceholder')}
            autoFocus
          />
        </div>

        <div className="max-h-72 overflow-y-auto" role="listbox" aria-label={t('orgSwitcher.title')}>
          {isLoading && (
            <p className="px-2 py-3 text-sm text-muted-fg">{t('orgSwitcher.loading')}</p>
          )}
          {isError && (
            <p className="px-2 py-3 text-sm text-destructive">{t('orgSwitcher.error')}</p>
          )}
          {!isLoading && !isError && orgs.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-fg">{t('orgSwitcher.empty')}</p>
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
                      className="flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm hover:bg-muted focus:bg-muted focus:outline-none"
                    >
                      <span className="flex flex-col">
                        <span className="font-medium text-fg">{org.name}</span>
                        <span className="text-xs text-muted-fg">{org.slug}</span>
                      </span>
                      {isCurrent && (
                        <span className="flex items-center gap-1 text-xs text-muted-fg">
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
      </DialogContent>
    </Dialog>
  );
}
