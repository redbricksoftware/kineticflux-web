import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { FlowVersionRowDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { useFlowVersions, useFlowVersion, useRevertFlow } from '@/api/flows/useFlowVersions';
import { ComponentNode } from './nodes/ComponentNode';
import { useAlertStore } from '@/stores/alertStore';
import { useQueryClient } from '@tanstack/react-query';
import { flowQueryKey } from '@/api/flows/useFlow';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function relativeTime(dateStr: Date | string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

// ── Version row ───────────────────────────────────────────────────────────────

interface VersionRowProps {
  version: FlowVersionRowDTO;
  isPublished: boolean;
  isDraft: boolean;
  canPublish: boolean;
  readOnly?: boolean;
  isActiveVersion?: boolean;
  onPreview: (versionId: string) => void;
  onRevert: (version: FlowVersionRowDTO) => void;
}

function VersionRow({ version, isPublished, isDraft, canPublish, readOnly, isActiveVersion, onPreview, onRevert }: VersionRowProps) {
  const { t } = useTranslation('canvas');
  return (
    <div
      className={`flex items-center gap-3 border-b border-border px-3 py-2 hover:bg-accent/50 ${isActiveVersion ? 'border-l-[3px] border-l-primary bg-primary/5' : ''}`}
      data-testid={`version-row-${version.flowVersionId}`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{t('versions.versionPrefix', { n: version.versionNumber })}</span>
          {isPublished && (
            <span
              data-testid={`version-published-badge-${version.flowVersionId}`}
              className="rounded-full bg-green-100 px-1.5 py-0.5 text-xs font-medium text-green-800"
            >
              {t('versions.published')}
            </span>
          )}
          {isDraft && !isPublished && (
            <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-800">
              {t('versions.draft')}
            </span>
          )}
          {isActiveVersion && (
            <span
              data-testid={`version-this-run-${version.flowVersionId}`}
              className="text-xs font-medium text-primary"
            >
              {t('versions.thisRun')}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-muted-foreground">
          {relativeTime(version.createdAt)} · {t('versions.by', { userId: version.createdByUserId.slice(0, 8) })}…
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
        <button
          type="button"
          onClick={() => onPreview(version.flowVersionId)}
          className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-accent"
        >
          {t('versions.preview')}
        </button>
        {canPublish && !isPublished && !readOnly && (
          <button
            type="button"
            data-testid={`version-revert-${version.flowVersionId}`}
            onClick={() => onRevert(version)}
            className="rounded px-2 py-1 text-xs text-primary hover:bg-accent"
          >
            {t('versions.revert')}
          </button>
        )}
      </div>
    </div>
  );
}

// ── Version preview (read-only xyflow) ────────────────────────────────────────

function VersionPreviewInner({ versionId, orgId, flowId }: { versionId: string; orgId: string; flowId: string }) {
  const { t } = useTranslation('canvas');
  const { data: version, isLoading, error } = useFlowVersion(orgId, flowId, versionId);
  const [nodes, , ] = useNodesState<Node>(
    (version?.data?.nodes as Node[] | undefined) ?? [],
  );
  const [edges, , ] = useEdgesState<Edge>(
    (version?.data?.edges as Edge[] | undefined) ?? [],
  );

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">{t('versions.loadingVersion')}</div>;
  if (error) return <div className="p-4 text-sm text-red-600">{t('versions.failedVersion')}</div>;

  return (
    <div className="h-64 w-full rounded-md border border-border overflow-hidden">
      <ReactFlow
        nodeTypes={nodeTypes}
        nodes={nodes}
        edges={edges}
        // Read-only: no change handlers
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
      >
        <Background />
        <Controls showInteractive={false} />
        <MiniMap />
      </ReactFlow>
    </div>
  );
}

function VersionPreview({ versionId, orgId, flowId }: { versionId: string; orgId: string; flowId: string }) {
  return (
    <ReactFlowProvider>
      <VersionPreviewInner versionId={versionId} orgId={orgId} flowId={flowId} />
    </ReactFlowProvider>
  );
}

// ── View (chrome-less, used by the Settings drawer History tab) ───────────────

interface ViewProps {
  orgId: string;
  flowId: string;
  publishedVersionId: string | null;
  draftVersionId: string | null;
  canPublish: boolean;
  readOnly?: boolean;
  activeVersionId?: string;
}

export function VersionHistoryView({
  orgId,
  flowId,
  publishedVersionId,
  draftVersionId,
  canPublish,
  readOnly,
  activeVersionId,
}: ViewProps) {
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useFlowVersions(orgId, flowId);
  const { push } = useAlertStore();
  const qc = useQueryClient();
  const { revert } = useRevertFlow(orgId, flowId);

  const { t } = useTranslation('canvas');
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [revertTarget, setRevertTarget] = useState<FlowVersionRowDTO | null>(null);
  const [reverting, setReverting] = useState(false);

  const allVersions = data?.pages.flatMap((p) => p.items) ?? [];

  async function handleRevert(version: FlowVersionRowDTO): Promise<void> {
    setReverting(true);
    try {
      await revert(version.flowVersionId);
      push({ variant: 'success', title: t('versions.revertSuccess', { version: version.versionNumber }) });
      await qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      setRevertTarget(null);
    } catch {
      push({ variant: 'error', title: t('versions.revertFailed') });
    } finally {
      setReverting(false);
    }
  }

  return (
    <div>
      {isLoading && <div className="p-4 text-sm text-muted-foreground">{t('versions.loading')}</div>}
      {error && <div className="p-4 text-sm text-red-600">{t('versions.failedLoad')}</div>}
      {allVersions.map((v) => (
        <div key={v.flowVersionId}>
          <VersionRow
            version={v}
            isPublished={v.flowVersionId === publishedVersionId}
            isDraft={v.flowVersionId === draftVersionId}
            canPublish={canPublish}
            readOnly={readOnly}
            isActiveVersion={v.flowVersionId === activeVersionId}
            onPreview={(id) => setPreviewVersionId((prev) => (prev === id ? null : id))}
            onRevert={(ver) => setRevertTarget(ver)}
          />
          {previewVersionId === v.flowVersionId && (
            <div className="px-3 py-2">
              <VersionPreview versionId={v.flowVersionId} orgId={orgId} flowId={flowId} />
            </div>
          )}
        </div>
      ))}
      {hasNextPage && (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="flex w-full items-center justify-center gap-1 py-2 text-xs text-muted-foreground hover:bg-accent disabled:opacity-50"
        >
          <ChevronDown className="h-3 w-3" />
          {isFetchingNextPage ? t('versions.loadingOlder') : t('versions.loadOlder')}
        </button>
      )}

      {revertTarget && (
        <Dialog open onOpenChange={(open) => { if (!open) setRevertTarget(null); }}>
          <DialogContent className="max-w-sm [&>button]:hidden" role="dialog" aria-label={t('versions.ariaLabel')}>
            <DialogHeader>
              <DialogTitle>{t('versions.revertConfirmTitle', { version: revertTarget.versionNumber })}</DialogTitle>
              <DialogDescription>
                {t('versions.revertConfirmBody', { version: revertTarget.versionNumber })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setRevertTarget(null)}>
                {t('versions.revertCancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void handleRevert(revertTarget)}
                disabled={reverting}
              >
                {reverting ? t('versions.reverting') : t('versions.revertSubmit')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
