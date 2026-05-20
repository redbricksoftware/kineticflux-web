import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAllFlows, type AllFlowsFilters, type PlatformFlowRow } from '@/api/platform/useAllFlows';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import {
  StartImpersonationForm,
  type ImpersonationTargetOrg,
  type ImpersonationTargetUser,
} from '../ImpersonationHistoryPage/StartImpersonationForm';

export function FlowsInventoryPage() {
  const { t } = useTranslation('platform');
  const navigate = useNavigate();
  const [filters, setFilters] = useState<AllFlowsFilters>({});
  const [impersonateUser, setImpersonateUser] = useState<ImpersonationTargetUser | null>(null);
  const [impersonateOrg, setImpersonateOrg] = useState<ImpersonationTargetOrg | null>(null);
  const [impersonateOpen, setImpersonateOpen] = useState(false);
  const { data: currentSession } = useImpersonationCurrent();

  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useAllFlows(filters);

  if (isLoading) return <div className="text-sm text-muted-fg">{t('common.loading')}</div>;
  if (isError) return <div className="text-sm text-red-600">{t('common.error')}</div>;

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  function handleSearch(value: string) {
    setFilters((prev) => ({ ...prev, search: value || undefined }));
  }

  function handleOrgFilter(value: string) {
    setFilters((prev) => ({ ...prev, organizationId: value || undefined }));
  }

  function handleVendorFilter(value: string) {
    setFilters((prev) => ({ ...prev, connectorVendor: value || undefined }));
  }

  function handleActiveToggle(e: React.ChangeEvent<HTMLSelectElement>) {
    const v = e.target.value;
    setFilters((prev) => ({
      ...prev,
      isActive: v === '' ? undefined : v === 'true',
    }));
  }

  function handleRowClick(row: PlatformFlowRow) {
    void navigate(`/platform/flows/${row.organizationId}/${row.flowId}`);
  }

  function handleImpersonate(row: PlatformFlowRow) {
    setImpersonateOrg({
      organizationId: row.organizationId,
      name: row.organizationName,
      externalOrgId: row.externalOrgId,
    });
    setImpersonateUser(
      row.lastEditedByUserId && row.lastEditedByEmail
        ? {
            userId: row.lastEditedByUserId,
            emailOrUserName: row.lastEditedByEmail,
            name: row.lastEditedByEmail,
            primaryOrgId: row.organizationId,
            primaryOrgName: row.organizationName,
            orgMembershipCount: 1,
          }
        : null,
    );
    setImpersonateOpen(true);
  }

  function formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString();
  }

  return (
    <div className="space-y-4 p-4">
      <h1 className="text-2xl font-semibold">{t('flows.title')}</h1>

      {/* Filter row */}
      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          placeholder={t('flows.filter.search')}
          className="rounded border px-3 py-1 text-sm"
          onChange={(e) => handleSearch(e.target.value)}
          aria-label={t('flows.filter.search')}
        />
        <input
          type="text"
          placeholder={t('flows.filter.org')}
          className="rounded border px-3 py-1 text-sm"
          onChange={(e) => handleOrgFilter(e.target.value)}
          aria-label={t('flows.filter.org')}
        />
        <input
          type="text"
          placeholder={t('flows.filter.vendor')}
          className="rounded border px-3 py-1 text-sm"
          onChange={(e) => handleVendorFilter(e.target.value)}
          aria-label={t('flows.filter.vendor')}
        />
        <select
          className="rounded border px-3 py-1 text-sm"
          onChange={handleActiveToggle}
          aria-label={t('flows.filter.status')}
          defaultValue=""
        >
          <option value="">{t('flows.filter.status')}</option>
          <option value="true">{t('flows.row.active')}</option>
          <option value="false">{t('flows.row.inactive')}</option>
        </select>
      </div>

      {/* Content */}
      {rows.length === 0 ? (
        <div className="text-sm text-muted-fg">{t('flows.empty')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs font-medium uppercase text-muted-fg">
                <th className="py-2 pr-4">{t('flows.row.organizationHeader')}</th>
                <th className="py-2 pr-4">{t('flows.row.flowHeader')}</th>
                <th className="py-2 pr-4">{t('flows.row.statusHeader')}</th>
                <th className="py-2 pr-4">{t('flows.row.lastRun')}</th>
                <th className="py-2 pr-4 text-right">{t('flows.row.actionsHeader')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.organizationId}-${row.flowId}`}
                  className="cursor-pointer border-b hover:bg-muted/50"
                  onClick={() => handleRowClick(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleRowClick(row);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${row.organizationName} — ${row.name}`}
                >
                  <td className="py-2 pr-4">
                    <div className="font-medium">{row.organizationName}</div>
                    {row.externalOrgId && (
                      <div className="text-xs text-muted-fg">{row.externalOrgId}</div>
                    )}
                  </td>
                  <td className="py-2 pr-4">{row.name}</td>
                  <td className="py-2 pr-4">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        row.isActive
                          ? 'bg-green-100 text-green-800'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {row.isActive ? t('flows.row.active') : t('flows.row.inactive')}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-muted-fg">
                    {formatDate(row.lastRunAt)}
                    {row.lastRunStatus && (
                      <span className="ml-1 text-xs">({row.lastRunStatus})</span>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-right">
                    <button
                      type="button"
                      className="rounded border px-2 py-0.5 text-xs hover:bg-amber-50 disabled:opacity-50"
                      disabled={!!currentSession}
                      title={currentSession ? t('impersonation.startForm.alreadyActive') : t('flows.row.impersonateHint')}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleImpersonate(row);
                      }}
                    >
                      {t('flows.row.impersonate')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasNextPage && (
        <button
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="rounded border px-3 py-1 text-sm disabled:opacity-50"
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </button>
      )}

      <StartImpersonationForm
        open={impersonateOpen}
        onClose={() => setImpersonateOpen(false)}
        prefilledUser={impersonateUser}
        prefilledOrg={impersonateOrg}
      />
    </div>
  );
}
