import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useAuditLog, type AuditLogFilters } from '@/api/platform/useAuditLog';
import {
  PageHeader,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
  Field,
  Label,
  Input,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  Banner,
} from '@/components/ui';

export function AuditLogPage() {
  const { t } = useTranslation('platform');
  const [searchParams, setSearchParams] = useSearchParams();
  const impersonationSessionId = searchParams.get('impersonationSessionId') ?? undefined;
  const [filters, setFilters] = useState<AuditLogFilters>({ impersonationSessionId });
  const [actorInput, setActorInput] = useState('');
  const [orgInput, setOrgInput] = useState('');
  const [actionInput, setActionInput] = useState('');

  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useAuditLog(filters);

  const rows = data?.pages.flatMap((p) => p.items) ?? [];

  function applyFilters() {
    setFilters({
      actorUserId: actorInput.trim() || undefined,
      targetOrgId: orgInput.trim() || undefined,
      action: actionInput.trim() || undefined,
      impersonationSessionId: filters.impersonationSessionId,
    });
  }

  function clearFilters() {
    setActorInput('');
    setOrgInput('');
    setActionInput('');
    setFilters({ impersonationSessionId: filters.impersonationSessionId });
  }

  function clearImpersonationFilter() {
    setFilters((prev) => ({ ...prev, impersonationSessionId: undefined }));
    const next = new URLSearchParams(searchParams);
    next.delete('impersonationSessionId');
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('auditLog.title')} />

      {filters.impersonationSessionId && (
        <div
          data-testid="audit-log-impersonation-pill"
          className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-100"
        >
          <span>
            {t('auditLog.filterPill.session', {
              sessionId: filters.impersonationSessionId.slice(0, 8),
            })}
          </span>
          <SecondaryButton
            type="button"
            aria-label={t('auditLog.filterPill.clearAriaLabel')}
            onClick={clearImpersonationFilter}
            className="rounded-full px-1.5 py-0.5 text-xs font-medium"
          >
            {t('auditLog.clear')}
          </SecondaryButton>
        </div>
      )}

      {/* Filter inputs */}
      <div className="flex flex-wrap gap-3 rounded border border-zinc-200 p-3 dark:border-white/10">
        <Field>
          <Label className="text-xs">{t('auditLog.col.actor')}</Label>
          <Input
            type="text"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            placeholder={t('auditLog.placeholder.actor')}
          />
        </Field>
        <Field>
          <Label className="text-xs">{t('auditLog.col.target')}</Label>
          <Input
            type="text"
            value={orgInput}
            onChange={(e) => setOrgInput(e.target.value)}
            placeholder={t('auditLog.placeholder.org')}
          />
        </Field>
        <Field>
          <Label className="text-xs">{t('auditLog.col.action')}</Label>
          <Input
            type="text"
            value={actionInput}
            onChange={(e) => setActionInput(e.target.value)}
            placeholder={t('auditLog.placeholder.action')}
          />
        </Field>
        <div className="flex items-end gap-2">
          <PrimaryButton type="button" onClick={applyFilters}>
            {t('auditLog.applyFilters')}
          </PrimaryButton>
          <SecondaryButton type="button" onClick={clearFilters}>
            {t('auditLog.clear')}
          </SecondaryButton>
        </div>
      </div>

      {isLoading && <LoadingState label={t('common.loading')} />}
      {isError && <Banner intent="danger" role="alert">{t('common.error')}</Banner>}

      {!isLoading && !isError && rows.length === 0 && (
        <p className="text-sm text-zinc-500">{t('auditLog.empty')}</p>
      )}

      {!isLoading && !isError && rows.length > 0 && (
        <div className="overflow-x-auto">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('auditLog.col.when')}</TableHeader>
                <TableHeader>{t('auditLog.col.actor')}</TableHeader>
                <TableHeader>{t('auditLog.col.action')}</TableHeader>
                <TableHeader>{t('auditLog.col.target')}</TableHeader>
                <TableHeader>{t('auditLog.col.metadata')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-xs">{new Date(r.createdAt).toLocaleString()}</TableCell>
                  <TableCell className="text-xs">{r.actorUserId}</TableCell>
                  <TableCell className="text-xs">{r.action}</TableCell>
                  <TableCell className="text-xs">
                    {r.targetOrgId ??
                      (r.targetResourceType && r.targetResourceId
                        ? `${r.targetResourceType}:${r.targetResourceId}`
                        : '—')}
                  </TableCell>
                  <TableCell className="text-xs">
                    <pre className="text-[10px] whitespace-pre-wrap">
                      {r.metadata ? JSON.stringify(r.metadata, null, 2) : ''}
                    </pre>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {hasNextPage && (
        <SecondaryButton
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetchingNextPage}
        >
          {isFetchingNextPage ? t('common.loading') : t('common.loadMore')}
        </SecondaryButton>
      )}
    </div>
  );
}
