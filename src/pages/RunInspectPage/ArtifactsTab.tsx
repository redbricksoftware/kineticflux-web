import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Copy, Trash2, X } from 'lucide-react';
import type { RunArtifactResponseDTO } from '@kineticflux/shared-dto/dist/run-artifact/dto/run-artifact.response.dto';
import {
  useRunArtifacts,
  useDownloadArtifact,
  useDeleteArtifact,
  isS3Artifact,
  getArtifactPath,
  ArtifactNotDeletableError,
} from '@/api/runs/useRunArtifacts';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

// ---------------------------------------------------------------------------
// DeleteConfirmDialog
// ---------------------------------------------------------------------------

interface DeleteConfirmDialogProps {
  artifact: RunArtifactResponseDTO | null;
  onClose: () => void;
  onConfirm: (artifact: RunArtifactResponseDTO) => void;
  isPending: boolean;
}

function DeleteConfirmDialog({
  artifact,
  onClose,
  onConfirm,
  isPending,
}: DeleteConfirmDialogProps) {
  const { t } = useTranslation('runs');
  if (!artifact) return null;

  return (
    <Dialog open={artifact !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('artifacts.delete.confirm.title')}</DialogTitle>
          <DialogDescription>
            {t('artifacts.delete.confirm.body', { filename: artifact.filename })}
            {isS3Artifact(artifact) && (
              <span className="mt-1 block text-amber-600 dark:text-amber-400">
                {t('artifacts.delete.confirm.s3Note')}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
          >
            {t('artifacts.delete.confirm.cancel')}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(artifact)}
            disabled={isPending}
            className="rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700 disabled:opacity-50"
          >
            {isPending ? '…' : t('artifacts.delete.confirm.submit')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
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
            setDeleteError(err.message);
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
          <button
            type="button"
            aria-label={t('artifacts.filter.clearVertex')}
            onClick={() => setActiveVertexFilter(null)}
            className="rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
          >
            <X size={10} />
          </button>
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
      <DeleteConfirmDialog
        artifact={pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDeleteConfirm}
        isPending={deleteMut.isPending}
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
  const { t } = useTranslation('runs');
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
      <td className="py-1 pr-3 text-muted-fg">{formatDate(artifact.createdAt)}</td>
      <td className="py-1 pr-3 text-muted-fg">{formatDate(artifact.expiresAt)}</td>
      <td className="py-1">
        <span className="flex items-center gap-1">
          {/* Download or Copy-path */}
          {isS3 ? (
            <button
              type="button"
              aria-label={t('artifacts.action.download')}
              onClick={onDownload}
              disabled={isDownloading}
              className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg disabled:opacity-50"
              data-testid={`artifact-download-${artifact.runArtifactId}`}
            >
              <Download size={12} />
            </button>
          ) : (
            <button
              type="button"
              aria-label={t('artifacts.action.copyPath')}
              onClick={onDownload}
              className="rounded p-1 text-muted-fg hover:bg-muted hover:text-fg"
              data-testid={`artifact-copy-path-${artifact.runArtifactId}`}
            >
              <Copy size={12} />
            </button>
          )}

          {/* Delete */}
          <button
            type="button"
            aria-label={t('artifacts.action.delete')}
            onClick={onDelete}
            className="rounded p-1 text-muted-fg hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950 dark:hover:text-red-400"
            data-testid={`artifact-delete-btn-${artifact.runArtifactId}`}
          >
            <Trash2 size={12} />
          </button>
        </span>
      </td>
    </tr>
  );
}
