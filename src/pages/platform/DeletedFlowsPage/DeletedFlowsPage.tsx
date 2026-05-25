import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDeletedFlows, useRestoreFlow, type DeletedFlowRow } from '@/api/platform/useDeletedFlows';
import { useLookupOrgs } from '@/api/platform/usePlatformLookup';
import { useAlertStore } from '@/stores/alertStore';

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

interface OrgSelectorProps {
  value: string;
  onChange: (v: string) => void;
}

function OrgSelector({ value, onChange }: OrgSelectorProps) {
  const { t } = useTranslation('admin');
  const [q, setQ] = useState('');
  const { data: results, isFetching } = useLookupOrgs(q);

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="deleted-flows-org" className="text-sm font-medium">
        {t('deletedFlows.orgSelectorLabel')}
      </label>
      <input
        id="deleted-flows-org"
        type="text"
        value={q}
        placeholder={t('deletedFlows.orgSelectorPlaceholder')}
        className="rounded border px-3 py-1 text-sm w-64"
        onChange={(e) => setQ(e.target.value)}
        aria-label={t('deletedFlows.orgSelectorLabel')}
      />
      {isFetching && (
        <span className="text-xs text-muted-fg">{t('deletedFlows.searching')}</span>
      )}
      {results && results.items.length > 0 && q.trim().length >= 2 && !value && (
        <ul
          className="absolute z-10 mt-1 max-h-48 w-64 overflow-auto rounded-md border bg-card-bg shadow-sm text-sm"
          role="listbox"
          aria-label={t('deletedFlows.orgSelectorLabel')}
        >
          {results.items.map((org) => (
            <li key={org.organizationId}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  onChange(org.organizationId);
                  setQ(org.name);
                }}
              >
                <span className="font-medium">{org.name}</span>
                {org.externalOrgId && (
                  <span className="ml-2 text-xs text-muted-fg">({org.externalOrgId})</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface RestoreButtonProps {
  row: DeletedFlowRow;
}

function RestoreButton({ row }: RestoreButtonProps) {
  const { t } = useTranslation('admin');
  const push = useAlertStore((s) => s.push);
  const restore = useRestoreFlow();

  function handleRestore() {
    restore.mutate(
      { orgId: row.organizationId, flowId: row.flowId },
      {
        onSuccess: () => {
          push({ variant: 'success', title: t('deletedFlows.restoreSuccess', { name: row.name }) });
        },
        onError: (err) => {
          push({
            variant: 'error',
            title: t('deletedFlows.restoreError'),
            description: err instanceof Error ? err.message : undefined,
          });
        },
      },
    );
  }

  return (
    <button
      type="button"
      className="rounded border px-2 py-0.5 text-xs hover:bg-green-50 disabled:opacity-50"
      disabled={restore.isPending}
      onClick={handleRestore}
      aria-label={t('deletedFlows.restoreAriaLabel', { name: row.name })}
    >
      {restore.isPending ? t('deletedFlows.restoring') : t('deletedFlows.restore')}
    </button>
  );
}

export function DeletedFlowsPage() {
  const { t } = useTranslation('admin');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgSelectorKey, setOrgSelectorKey] = useState(0);

  const { data: rows, isLoading, isError } = useDeletedFlows(selectedOrgId);

  function handleOrgChange(orgId: string) {
    setSelectedOrgId(orgId);
  }

  function handleClearOrg() {
    setSelectedOrgId(null);
    setOrgSelectorKey((k) => k + 1);
  }

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-2xl font-semibold">{t('deletedFlows.pageTitle')}</h1>
      <p className="text-sm text-muted-fg">{t('deletedFlows.pageSubtitle')}</p>

      <div className="relative flex flex-wrap items-center gap-3">
        <OrgSelector
          key={orgSelectorKey}
          value={selectedOrgId ?? ''}
          onChange={handleOrgChange}
        />
        {selectedOrgId && (
          <button
            type="button"
            className="text-xs text-muted-fg hover:text-fg underline"
            onClick={handleClearOrg}
          >
            {t('deletedFlows.clearOrg')}
          </button>
        )}
      </div>

      {!selectedOrgId && (
        <div className="rounded-lg border bg-muted/30 px-6 py-10 text-center text-sm text-muted-fg">
          {t('deletedFlows.selectOrgPrompt')}
        </div>
      )}

      {selectedOrgId && isLoading && (
        <div className="text-sm text-muted-fg">{t('deletedFlows.loading')}</div>
      )}

      {selectedOrgId && isError && (
        <div className="text-sm text-red-600">{t('deletedFlows.loadError')}</div>
      )}

      {selectedOrgId && !isLoading && !isError && rows?.length === 0 && (
        <div className="rounded-lg border bg-muted/30 px-6 py-10 text-center text-sm text-muted-fg">
          {t('deletedFlows.empty')}
        </div>
      )}

      {selectedOrgId && !isLoading && !isError && rows && rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-fg">
                <th className="px-4 py-2 font-medium">{t('deletedFlows.column.name')}</th>
                <th className="px-4 py-2 font-medium">{t('deletedFlows.column.organization')}</th>
                <th className="px-4 py-2 font-medium">{t('deletedFlows.column.deletedAt')}</th>
                <th className="px-4 py-2 font-medium">{t('deletedFlows.column.deletedBy')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('deletedFlows.column.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.flowId} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-2 font-medium">{row.name}</td>
                  <td className="px-4 py-2">
                    <span>{row.organizationName}</span>
                    {row.externalOrgId && (
                      <span className="ml-2 text-xs text-muted-fg">({row.externalOrgId})</span>
                    )}
                  </td>
                  <td className="px-4 py-2 tabular-nums text-muted-fg" title={row.deletedAt}>
                    {formatRelativeTime(row.deletedAt)}
                  </td>
                  <td className="px-4 py-2 text-muted-fg">
                    {row.deletedByEmail ?? (
                      <span className="italic text-muted-fg">{t('deletedFlows.unknownActor')}</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    <RestoreButton row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
