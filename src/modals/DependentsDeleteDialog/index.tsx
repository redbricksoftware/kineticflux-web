import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import type { DependentFlowDTO } from '@/api/dependency-graph';
import type { InUseConnectorFlowDTO } from '@/api/dependency-graph/dependentFlowsOf';
import {
  Banner,
  FormDialog,
  SecondaryButton,
  CancelButton,
  DeleteButton,
  Input,
} from '@/components/ui';

// WEB-QUAL-001: DeleteSecretRefModal and DeleteConnectorInstanceModal were
// ~95% duplicated (200+ lines each) — same loading/no-dependents/blocked/
// force-delete-with-typed-confirmation branching, differing only in which
// entity is being deleted and its i18n copy. This component owns that shared
// branching; each caller supplies its own data-fetching hook, delete
// mutation, and entity-specific title/description strings.

export interface DependentsDeleteDialogProps {
  open: boolean;
  onClose: () => void;
  dependents: Pick<UseQueryResult<DependentFlowDTO[]>, 'data' | 'isLoading' | 'isFetching' | 'isError' | 'refetch'>;
  canAdmin: boolean;
  targetName: string;
  /** e.g. t('settings:secrets.delete.title') / t('settings:connectors.delete.title') */
  deleteTitle: string;
  /** e.g. t('settings:secrets.delete.confirm', { name }) */
  deleteConfirmDescription: string;
  isPending: boolean;
  deleteError?: string | null;
  inUseFlows?: ReadonlyArray<InUseConnectorFlowDTO>;
  onStandardDelete: () => void;
  onForceDelete: () => void;
}

export function DependentsDeleteDialog({
  open,
  onClose,
  dependents: query,
  canAdmin,
  targetName,
  deleteTitle,
  deleteConfirmDescription,
  isPending,
  deleteError,
  inUseFlows,
  onStandardDelete,
  onForceDelete,
}: DependentsDeleteDialogProps) {
  const { t } = useTranslation(['admin', 'common']);
  const [typedName, setTypedName] = useState('');

  const dependents = query.data ?? [];
  const hasDependents = dependents.length > 0;
  const hasInUseError = Boolean(deleteError) || Boolean(inUseFlows && inUseFlows.length > 0);

  function renderDeleteError() {
    if (!hasInUseError) return null;
    return (
      <Banner intent="danger" role="alert" className="mt-3">
        <div className="flex flex-col gap-2">
          {deleteError && <span>{deleteError}</span>}
          {inUseFlows && inUseFlows.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {inUseFlows.map((f) => (
                <li key={f.flowId}>
                  <Link
                    to={`/flows/${f.flowId}`}
                    className="font-medium underline underline-offset-4"
                    onClick={handleClose}
                  >
                    {f.flowName}
                  </Link>
                  {f.vertexNames.length > 0 && (
                    <span className="ml-1 opacity-80">({f.vertexNames.join(', ')})</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Banner>
    );
  }

  function handleClose() {
    setTypedName('');
    onClose();
  }

  // ── Loading state ────────────────────────────────────────────────────────────

  if (query.isLoading) {
    return (
      <FormDialog open={open} onClose={handleClose} title={deleteTitle} footer={null}>
        <div className="flex items-center justify-center py-6" aria-label={t('common:status.loading')}>
          <span className="animate-spin h-5 w-5 rounded-full border-2 border-border border-t-foreground" aria-hidden="true" />
        </div>
      </FormDialog>
    );
  }

  // ── Branch 1 — no dependents ─────────────────────────────────────────────────

  if (!hasDependents) {
    return (
      <FormDialog
        open={open}
        onClose={handleClose}
        title={
          <span className="flex items-center gap-2">
            <Trash2 size={18} aria-hidden="true" className="text-destructive" />
            {deleteTitle}
          </span>
        }
        description={deleteConfirmDescription}
        footer={
          <>
            <CancelButton type="button" onClick={handleClose} disabled={isPending}>
              {t('common:actions.cancel')}
            </CancelButton>
            <DeleteButton type="button" onClick={onStandardDelete} disabled={isPending}>
              {isPending ? t('common:actions.deleting') : t('common:actions.delete')}
            </DeleteButton>
          </>
        }
        size="md"
      >
        {query.isError && query.data === undefined ? (
          <Banner intent="warning" role="alert">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{t('admin:dependencyGraph.dependents.checkFailed')}</span>
              <SecondaryButton type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
                {t('common:actions.retry')}
              </SecondaryButton>
            </div>
          </Banner>
        ) : null}
        {renderDeleteError()}
        {!(query.isError && query.data === undefined) && !hasInUseError ? <div /> : null}
      </FormDialog>
    );
  }

  // ── Branch 2 — dependents exist, user is NOT admin ────────────────────────────

  if (!canAdmin) {
    return (
      <FormDialog
        open={open}
        onClose={handleClose}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangle size={18} aria-hidden="true" className="text-amber-500" />
            {t('admin:dependencyGraph.dependents.blockedTitle')}
          </span>
        }
        description={t('admin:dependencyGraph.dependents.blocked', { count: dependents.length })}
        footer={
          <CancelButton type="button" onClick={handleClose}>
            {t('common:actions.close')}
          </CancelButton>
        }
        size="md"
      >
        <ul className="ml-1 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
          {dependents.map((d) => (
            <li key={`${d.flowId}-${d.vertexId}`}>
              <Link
                to={`/flows/${d.flowId}`}
                className="text-primary underline-offset-4 hover:underline"
                onClick={handleClose}
              >
                {t('admin:dependencyGraph.dependents.perFlow', {
                  componentName: d.componentName,
                  flowId: d.flowId,
                })}
              </Link>
            </li>
          ))}
        </ul>
      </FormDialog>
    );
  }

  // ── Branch 3 — dependents exist, user IS admin ────────────────────────────────

  return (
    <FormDialog
      open={open}
      onClose={handleClose}
      title={
        <span className="flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden="true" className="text-destructive" />
          {t('admin:dependencyGraph.dependents.forceTitle', { name: targetName })}
        </span>
      }
      description={t('admin:dependencyGraph.dependents.forceDescription', { count: dependents.length })}
      footer={
        <>
          <CancelButton type="button" onClick={handleClose} disabled={isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <DeleteButton
            type="button"
            onClick={onForceDelete}
            disabled={typedName !== targetName || isPending}
          >
            {isPending
              ? t('common:actions.deleting')
              : t('admin:dependencyGraph.dependents.forceDeleteButton', { count: dependents.length })}
          </DeleteButton>
        </>
      }
      size="md"
    >
      <>
        <ul className="ml-1 flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
          {dependents.map((d) => (
            <li key={`${d.flowId}-${d.vertexId}`}>
              <Link
                to={`/flows/${d.flowId}`}
                className="text-primary underline-offset-4 hover:underline"
                onClick={handleClose}
              >
                {t('admin:dependencyGraph.dependents.perFlow', {
                  componentName: d.componentName,
                  flowId: d.flowId,
                })}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="confirm-target-name" className="text-sm font-medium">
            {t('admin:dependencyGraph.dependents.confirmType')}
          </label>
          <Input
            id="confirm-target-name"
            type="text"
            value={typedName}
            onChange={(e) => { setTypedName(e.target.value); }}
            placeholder={targetName}
            aria-label={t('admin:dependencyGraph.dependents.confirmType')}
          />
        </div>
        {renderDeleteError()}
      </>
    </FormDialog>
  );
}
