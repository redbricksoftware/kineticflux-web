import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { useDeletedFlows, useRestoreFlow, type DeletedFlowRow } from '@/api/platform/useDeletedFlows';
import { useLookupOrgs } from '@/api/platform/usePlatformLookup';
import {
  PageHeader,
  LoadingState,
  EmptyState,
  PrimaryButton,
  CancelButton,
  Field,
  Label,
  Input,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  useToast,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import { formatRelativeTime } from '@/lib/format/relativeTime';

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
      <Field>
        <Label htmlFor="deleted-flows-org">{t('deletedFlows.orgSelectorLabel')}</Label>
        <Input
          id="deleted-flows-org"
          type="text"
          value={q}
          placeholder={t('deletedFlows.orgSelectorPlaceholder')}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('deletedFlows.orgSelectorLabel')}
        />
      </Field>
      {isFetching && (
        <span className="text-xs text-zinc-500">{t('deletedFlows.searching')}</span>
      )}
      {results && results.items.length > 0 && q.trim().length >= 2 && !value && (
        <ul
          className="absolute z-10 mt-1 max-h-48 w-64 overflow-auto rounded-md border border-zinc-200 bg-white shadow-sm text-sm dark:border-white/10 dark:bg-zinc-900"
          role="listbox"
          aria-label={t('deletedFlows.orgSelectorLabel')}
        >
          {results.items.map((org) => (
            <li key={org.organizationId}>
              {/* Raw <button> kept: custom listbox option with internal layout — no intent button maps to role="option" in a dropdown. */}
              {/* eslint-disable-next-line no-restricted-syntax */}
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
                onClick={() => {
                  onChange(org.organizationId);
                  setQ(org.name);
                }}
              >
                <span className="font-medium">{org.name}</span>
                {org.externalOrgId && (
                  <span className="ml-2 text-xs text-zinc-500">({org.externalOrgId})</span>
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
  orgId: string;
}

function RestoreButton({ row, orgId }: RestoreButtonProps) {
  const { t } = useTranslation('admin');
  const toast = useToast();
  const restore = useRestoreFlow();

  function handleRestore() {
    restore.mutate(
      { orgId, flowId: row.flowId },
      {
        onSuccess: () => {
          toast.success(t('deletedFlows.restoreSuccess', { name: row.name }));
        },
        onError: (err) => {
          toast.error(
            t('deletedFlows.restoreError'),
            refusalReasonOf(err, t),
          );
        },
      },
    );
  }

  return (
    <PrimaryButton
      type="button"
      disabled={restore.isPending}
      onClick={handleRestore}
      aria-label={t('deletedFlows.restoreAriaLabel', { name: row.name })}
    >
      {restore.isPending ? t('deletedFlows.restoring') : t('deletedFlows.restore')}
    </PrimaryButton>
  );
}

export function DeletedFlowsPage() {
  const { t } = useTranslation('admin');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgSelectorKey, setOrgSelectorKey] = useState(0);

  const query = useDeletedFlows(selectedOrgId);
  const { data: rows, isLoading, isError } = query;

  function handleOrgChange(orgId: string) {
    setSelectedOrgId(orgId);
  }

  function handleClearOrg() {
    setSelectedOrgId(null);
    setOrgSelectorKey((k) => k + 1);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('deletedFlows.pageTitle')}
        description={t('deletedFlows.pageSubtitle')}
      />

      <div className="relative flex flex-wrap items-center gap-3">
        <OrgSelector
          key={orgSelectorKey}
          value={selectedOrgId ?? ''}
          onChange={handleOrgChange}
        />
        {selectedOrgId && (
          <CancelButton type="button" onClick={handleClearOrg}>
            {t('deletedFlows.clearOrg')}
          </CancelButton>
        )}
      </div>

      {!selectedOrgId && (
        <EmptyState title={t('deletedFlows.selectOrgPrompt')} />
      )}

      {selectedOrgId && isLoading && <LoadingState label={t('deletedFlows.loading')} />}

      {selectedOrgId && <RefreshFailed query={query} />}
      {selectedOrgId && isError && !rows && <LoadFailed query={query} title={t('deletedFlows.loadError')} />}

      {selectedOrgId && rows?.length === 0 && (
        <EmptyState title={t('deletedFlows.empty')} />
      )}

      {selectedOrgId && rows && rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-white/10">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('deletedFlows.column.name')}</TableHeader>
                <TableHeader>{t('deletedFlows.column.organization')}</TableHeader>
                <TableHeader>{t('deletedFlows.column.deletedAt')}</TableHeader>
                <TableHeader>{t('deletedFlows.column.deletedBy')}</TableHeader>
                <TableHeader className="text-right">{t('deletedFlows.column.actions')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.flowId}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell>
                    {row.organizationName && <span>{row.organizationName}</span>}
                    {row.externalOrgId && (
                      <span className="ml-2 text-xs text-zinc-500">({row.externalOrgId})</span>
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums text-zinc-500" title={row.deletedAt}>
                    {formatRelativeTime(row.deletedAt, t)}
                  </TableCell>
                  <TableCell className="text-zinc-500">
                    {row.deletedByEmail ?? (
                      <span className="italic text-zinc-500">{t('deletedFlows.unknownActor')}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <RestoreButton row={row} orgId={selectedOrgId} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
