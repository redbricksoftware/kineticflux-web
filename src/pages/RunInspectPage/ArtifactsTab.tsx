import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Copy, Trash2, X } from 'lucide-react';
import type { RunArtifactResponseDTO } from '@kineticflux/shared-dto/run-artifact/dto/run-artifact.response.dto';
import {
  useRunArtifacts,
  useDownloadArtifact,
  useDeleteArtifact,
  isS3Artifact,
  getArtifactPath,
  ArtifactNotDeletableError,
} from '@/api/runs/useRunArtifacts';
import { DangerConfirmDialog, IconButton } from '@/components/ui';
import { messageFor } from '@/lib/httpError';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number | string): string {
  const n = typeof bytes === 'string' ? Number(bytes) : bytes;
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(d: Date | string | null | undefined, locale?: string): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(locale || undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

// ---------------------------------------------------------------------------
// ArtifactsTab
// ---------------------------------------------------------------------------

interface Props {
  orgId: string;
  flowRunId: string;
  /** Pre-selected vertex; can be cleared by user to show all. */
  initialVertexId?: string | null;
}

export function ArtifactsTab({ orgId, flowRunId, initialVertexId }: Props) {
  const { t } = useTranslation('runs');

  const [activeVertexFilter, setActiveVertexFilter] = useState<string | null>(
    initialVertexId ?? null,
  );
  const [pendingDelete, setPendingDelete] = useState<RunArtifactResponseDTO | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const artifactsQ = useRunArtifacts(orgId, flowRunId, {
    enabled: Boolean(flowRunId),
  });

  const downloadMut = useDownloadArtifact();
  const deleteMut = useDeleteArtifact();

  // Client-side filter — single cache entry, filter in render.
  // Step-trace rows (metadataJson.kind === 'step-trace') are hidden here;
  // they render in the Steps tab instead (Spec 5 §7.3).
  const allUserArtifacts = (artifactsQ.data ?? []).filter(
    (a) => (a.metadataJson as { kind?: string } | null)?.kind !== 'step-trace',
  );
  const rows = activeVertexFilter
    ? allUserArtifacts.filter((r) => r.vertexId === activeVertexFilter)
    : allUserArtifacts;

  function handleDownload(artifact: RunArtifactResponseDTO) {
    if (!isS3Artifact(artifact)) {
      void navigator.clipboard.writeText(getArtifactPath(artifact));
      return;
    }
    downloadMut.mutate({ orgId, runArtifactId: artifact.runArtifactId });
  }

  function handleDeleteConfirm(artifact: RunArtifactResponseDTO) {
    setDeleteError(null);
    deleteMut.mutate(
      { orgId, runArtifactId: artifact.runArtifactId, flowRunId },
      {
        onSuccess: () => {
          setPendingDelete(null);
        },
        onError: (err) => {
          if (err instanceof ArtifactNotDeletableError) {
            setDeleteError(t('artifacts.error.deleteForbidden'));
          } else {
            setDeleteError(messageFor(err, t));
          }
          setPendingDelete(null);
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-2 px-3 py-2">
      {/* Vertex filter chip */}
      {activeVertexFilter && (
        <div className="flex items-center gap-1">
          <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-fg">
            {activeVertexFilter}
          </span>
          <IconButton
            aria-label={t('artifacts.filter.clearVertex')}
            onClick={() => setActiveVertexFilter(null)}
          >
            <X data-slot="icon" size={10} />
          </IconButton>
        </div>
      )}

      {/* Error banner */}
      {deleteError && (
        <p
          role="alert"
          className="rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-700 dark:border-red-700 dark:bg-red-950 dark:text-red-300"
          data-testid="artifact-delete-error"
        >
          {deleteError}
        </p>
      )}

      {/* Loading / error states */}
      {artifactsQ.isLoading && (
        <p className="text-xs text-muted-fg">{t('snapshotInspector.loading')}</p>
      )}
      {artifactsQ.isError && (
        <p className="text-xs text-red-600">{t('snapshotInspector.loadFailed')}</p>
      )}

      {/* Empty state */}
      {!artifactsQ.isLoading && !artifactsQ.isError && rows.length === 0 && (
        <div className="py-6 text-center">
          <p className="text-sm font-medium text-fg">{t('artifacts.empty.heading')}</p>
          <p className="mt-1 text-xs text-muted-fg">{t('artifacts.empty.body')}</p>
        </div>
      )}

      {/* Table */}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-[10px] font-semibold uppercase tracking-wide text-muted-fg">
                <th className="pb-1 pr-3">{t('artifacts.column.filename')}</th>
                <th className="pb-1 pr-3">{t('artifacts.column.mimeType')}</th>
                <th className="pb-1 pr-3">{t('artifacts.column.size')}</th>
                <th className="pb-1 pr-3">{t('artifacts.column.created')}</th>
                <th className="pb-1 pr-3">{t('artifacts.column.expires')}</th>
                <th className="pb-1">{t('artifacts.column.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((artifact) => (
                <ArtifactRow
                  key={artifact.runArtifactId}
                  artifact={artifact}
                  onDownload={() => handleDownload(artifact)}
                  onDelete={() => {
                    setDeleteError(null);
                    setPendingDelete(artifact);
                  }}
                  isDownloading={
                    downloadMut.isPending &&
                    downloadMut.variables?.runArtifactId === artifact.runArtifactId
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Delete confirmation dialog */}
      <DangerConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => { if (pendingDelete) handleDeleteConfirm(pendingDelete); }}
        title={t('artifacts.delete.confirm.title')}
        description={
          pendingDelete ? (
            <>
              {t('artifacts.delete.confirm.body', { filename: pendingDelete.filename })}
              {isS3Artifact(pendingDelete) && (
                <span className="mt-1 block text-amber-600 dark:text-amber-400">
                  {t('artifacts.delete.confirm.s3Note')}
                </span>
              )}
            </>
          ) : undefined
        }
        confirmLabel={deleteMut.isPending ? '…' : t('artifacts.delete.confirm.submit')}
        cancelLabel={t('artifacts.delete.confirm.cancel')}
        busy={deleteMut.isPending}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// ArtifactRow
// ---------------------------------------------------------------------------

interface RowProps {
  artifact: RunArtifactResponseDTO;
  onDownload: () => void;
  onDelete: () => void;
  isDownloading: boolean;
}

function ArtifactRow({ artifact, onDownload, onDelete, isDownloading }: RowProps) {
  const { t, i18n } = useTranslation('runs');
  const isS3 = isS3Artifact(artifact);

  return (
    <tr
      className="border-b border-border/50 last:border-b-0 hover:bg-muted/30"
      data-testid={`artifact-row-${artifact.runArtifactId}`}
    >
      <td className="py-1 pr-3 font-mono" title={artifact.filename}>
        <span className="block max-w-[160px] truncate">{artifact.filename}</span>
      </td>
      <td className="py-1 pr-3 text-muted-fg">{artifact.mimeType}</td>
      <td className="py-1 pr-3 tabular-nums">{formatBytes(artifact.sizeBytes)}</td>
      <td className="py-1 pr-3 text-muted-fg">{formatDate(artifact.createdAt, i18n.language)}</td>
      <td className="py-1 pr-3 text-muted-fg">{formatDate(artifact.expiresAt, i18n.language)}</td>
      <td className="py-1">
        <span className="flex items-center gap-1">
          {/* Download or Copy-path */}
          {isS3 ? (
            <IconButton
              aria-label={t('artifacts.action.download')}
              onClick={onDownload}
              disabled={isDownloading}
              data-testid={`artifact-download-${artifact.runArtifactId}`}
            >
              <Download data-slot="icon" size={12} />
            </IconButton>
          ) : (
            <IconButton
              aria-label={t('artifacts.action.copyPath')}
              onClick={onDownload}
              data-testid={`artifact-copy-path-${artifact.runArtifactId}`}
            >
              <Copy data-slot="icon" size={12} />
            </IconButton>
          )}

          {/* Delete */}
          <IconButton
            aria-label={t('artifacts.action.delete')}
            onClick={onDelete}
            data-testid={`artifact-delete-btn-${artifact.runArtifactId}`}
          >
            <Trash2 data-slot="icon" size={12} />
          </IconButton>
        </span>
      </td>
    </tr>
  );
}
