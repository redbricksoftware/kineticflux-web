import { stepNames } from '@/lib/stepNames';
import { useComponentManifests } from '@/hooks/useComponentManifests';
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
import type { FlowVersionRowDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { isAxiosError } from 'axios';
import { refusalReasonOf } from '@/lib/httpError';
import type { UpgradeStatus } from '@/api/flows/componentUpgrade';
import { formatValidationError, lockedByText } from '@/lib/saveErrors';
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/components/component-node.dto';
import { flowVersionQuery, useFlowVersions, useFlowVersion, useRevertFlow } from '@/api/flows/useFlowVersions';
import { ComponentNode } from './nodes/ComponentNode';
import { IncomingByInputProvider } from './nodes/IncomingByInputContext';
import { useTranslatedManifestsCtx } from './nodes/TranslatedManifestsContext';
import { CanvasRunControlsContext, NO_RUN_CONTROLS } from './nodes/CanvasRunControlsContext';
import { NO_NODE_STATUS, RunNodeStatusContext } from './runs/RunEventsContext';
import { applyRunStyledEdges } from './runs/runStyledEdges';
import { NO_PUBLISH_FAILURES, PublishFailedContext } from './publishFailedContext';
import { useCanvasColorMode } from '@/canvas/useCanvasColorMode';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { useAlertStore } from '@/stores/alertStore';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { flowQueryKey } from '@/api/flows/useFlow';
import { DangerConfirmDialog, CancelButton, PrimaryButton } from '@/components/ui';
import { formatRelativeTime } from '@/lib/format/relativeTime';

// Module-scope: prevents xyflow remount on every render
const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;

// (relativeTime helper removed — callers now use formatRelativeTime from @/lib/format/relativeTime)

// ── Version row ───────────────────────────────────────────────────────────────

interface VersionRowProps {
  version: FlowVersionRowDTO;
  isPublished: boolean;
  isDraft: boolean;
  canPublish: boolean;
  readOnly?: boolean;
  isActiveVersion?: boolean;
  currentUser?: { userId: string; name?: string | null; emailOrUserName?: string | null } | null;
  onPreview: (versionId: string) => void;
  onRevert: (version: FlowVersionRowDTO) => void;
}

function VersionRow({ version, isPublished, isDraft, canPublish, readOnly, isActiveVersion, currentUser, onPreview, onRevert }: VersionRowProps) {
  const { t } = useTranslation('canvas');
  const authorLabel =
    currentUser && version.createdByUserId === currentUser.userId
      ? (currentUser.name || currentUser.emailOrUserName || `${version.createdByUserId.slice(0, 8)}…`)
      : `${version.createdByUserId.slice(0, 8)}…`;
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
          {formatRelativeTime(String(version.createdAt), t)} · {t('versions.by', { userId: authorLabel })}
        </div>
      </div>
      <div className="flex shrink-0 gap-1">
        <CancelButton
          type="button"
          onClick={() => onPreview(version.flowVersionId)}
        >
          {t('versions.preview')}
        </CancelButton>
        {canPublish && !isPublished && !readOnly && (
          <PrimaryButton
            type="button"
            data-testid={`version-revert-${version.flowVersionId}`}
            onClick={() => onRevert(version)}
          >
            {t('versions.revert')}
          </PrimaryButton>
        )}
      </div>
    </div>
  );
}

// ── Version preview (read-only xyflow) ────────────────────────────────────────

// Inner component that only mounts once data is available — fixes finding #4
// (PATTERN-KEYREMOUNT: seeding local state from a loading prop).
function VersionPreviewLoaded({
  nodes: initialNodes,
  edges: initialEdges,
}: {
  nodes: Node[];
  edges: Edge[];
}) {
  const canvasColorMode = useCanvasColorMode();
  const [nodes] = useNodesState<Node>(initialNodes);
  const [edges] = useEdgesState<Edge>(applyRunStyledEdges(initialEdges, new Map()));
  const manifests = useTranslatedManifestsCtx();
  return (
    <IncomingByInputProvider nodes={nodes} edges={edges} manifests={manifests}>
    <div className="h-64 w-full rounded-md border border-border overflow-hidden">
      <ReactFlow
        forceColorMode={canvasColorMode}
        nodeTypes={nodeTypes}
        nodes={nodes}
        edges={edges}
        // Read-only: no change handlers
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
      >
        <Background />
        <Controls showInteractive={false} />
        <MiniMap />
      </ReactFlow>
    </div>
    </IncomingByInputProvider>
  );
}

function VersionPreviewInner({ versionId, orgId, flowId }: { versionId: string; orgId: string; flowId: string }) {
  const { t } = useTranslation('canvas');
  const { data: version, isLoading, error } = useFlowVersion(orgId, flowId, versionId);

  if (isLoading) return <div className="p-4 text-sm text-muted-foreground">{t('versions.loadingVersion')}</div>;
  if (error) return <div className="p-4 text-sm text-red-600">{t('versions.failedVersion')}</div>;

  // Re-key on versionId + data-loaded so VersionPreviewLoaded remounts with
  // fresh initial state when the query resolves (PATTERN-KEYREMOUNT).
  const loaded = !isLoading && version != null;
  return (
    <VersionPreviewLoaded
      key={`${versionId}-${String(loaded)}`}
      nodes={(version?.data?.nodes as Node[] | undefined) ?? []}
      edges={(version?.data?.edges as Edge[] | undefined) ?? []}
    />
  );
}

/** The history is inside the live canvas, and its steps have the same ids: nothing of the canvas may reach them. */
function VersionPreview({ versionId, orgId, flowId }: { versionId: string; orgId: string; flowId: string }) {
  return (
    <CanvasModeProvider value="readOnly">
      <CanvasRunControlsContext.Provider value={NO_RUN_CONTROLS}>
        <RunNodeStatusContext.Provider value={NO_NODE_STATUS}>
          <PublishFailedContext.Provider value={NO_PUBLISH_FAILURES}>
            <ReactFlowProvider>
              <VersionPreviewInner versionId={versionId} orgId={orgId} flowId={flowId} />
            </ReactFlowProvider>
          </PublishFailedContext.Provider>
        </RunNodeStatusContext.Provider>
      </CanvasRunControlsContext.Provider>
    </CanvasModeProvider>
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
  /** Of the canvas behind it. A revert replaces them. */
  hasUnsavedChanges?: boolean;
}

export function VersionHistoryView({
  orgId,
  flowId,
  publishedVersionId,
  draftVersionId,
  canPublish,
  readOnly,
  activeVersionId,
  hasUnsavedChanges = false,
}: ViewProps) {
  const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useFlowVersions(orgId, flowId);
  const push = useAlertStore((s) => s.push);
  const qc = useQueryClient();
  const { revert } = useRevertFlow(orgId, flowId);
  const { data: manifests } = useComponentManifests(orgId);
  const currentUser = useAuthStore((s) => s.user);

  const { t } = useTranslation('canvas');
  const [previewVersionId, setPreviewVersionId] = useState<string | null>(null);
  const [revertTarget, setRevertTarget] = useState<FlowVersionRowDTO | null>(null);
  const [reverting, setReverting] = useState(false);

  const allVersions = data?.pages.flatMap((p) => p.items) ?? [];

  /** Why svc did not make the version live (409, 422). Empty for an outage. */
  async function reasonsOfRefusal(err: unknown, versionId: string): Promise<string[]> {
    if (!isAxiosError<{ code?: string; lockedByName?: string | null; errors?: ValidationError[] }>(err)) return [];
    const body = err.response?.data;
    if (body?.code === 'FLOW_LOCKED') return [lockedByText(body.lockedByName, t)];
    const errors = body?.errors ?? [];
    if (errors.length === 0) {
      const reason = refusalReasonOf(err, t);
      return reason ? [reason] : [];
    }
    const version = await qc.fetchQuery(flowVersionQuery(orgId, flowId, versionId)).catch(() => null);
    const steps = version?.data.nodes ?? [];
    const nameOf = stepNames(steps, manifests);
    /** The step names a connection, so it is not one that was never chosen. */
    const lostItsConnection = (e: ValidationError) =>
      e.code === 'MISSING_REQUIRED_INPUT' && (version === null || Boolean((steps.find((n) => n.id === e.nodeId)?.data as Record<string, unknown> | undefined)?.[e.inputName]));
    const stepsOf = (which: ValidationError[]) => [...new Set(which.map((e) => nameOf((e as { nodeId: string }).nodeId)))].join(', ');
    const noConnection = errors.filter(lostItsConnection);
    const badSchedule = errors.filter((e) => (e as { code: string }).code === 'INVALID_SCHEDULE');
    // The window that asks shows the draft, not this version.
    const asks = errors.filter((e) => {
      const { code, status } = e as unknown as { code: string; status?: UpgradeStatus };
      return code === 'COMPONENT_UPGRADE' && status !== 'newer' && status !== 'failed';
    });
    return [
      ...(noConnection.length > 0 ? [t('versions.revertNoConnection', { steps: stepsOf(noConnection) })] : []),
      ...(badSchedule.length > 0 ? [t('versions.revertBadSchedule', { steps: stepsOf(badSchedule) })] : []),
      ...(asks.length > 0 ? [t('versions.revertNeedsAnswer', { steps: stepsOf(asks) })] : []),
      ...errors.filter((e) => ![noConnection, badSchedule, asks].some((of) => of.includes(e))).map((e) => formatValidationError(e, t, nameOf)),
    ];
  }

  async function handleRevert(version: FlowVersionRowDTO): Promise<void> {
    setReverting(true);
    try {
      await revert(version.flowVersionId);
      push({ variant: 'success', title: t('versions.revertSuccess', { version: version.versionNumber }) });
      await qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
      setRevertTarget(null);
    } catch (err) {
      const reasons = await reasonsOfRefusal(err, version.flowVersionId);
      push(
        reasons.length > 0
          ? {
              variant: 'error',
              title: t('versions.revertRefused', { version: version.versionNumber }),
              description: [...reasons, t('versions.revertUnchanged')].join(' '),
              ttl: null,
            }
          : { variant: 'error', title: t('versions.revertFailed') },
      );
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
            currentUser={currentUser}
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
        <CancelButton
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="flex w-full items-center justify-center gap-1 py-2"
        >
          <ChevronDown className="h-3 w-3" />
          {isFetchingNextPage ? t('versions.loadingOlder') : t('versions.loadOlder')}
        </CancelButton>
      )}

      <DangerConfirmDialog
        open={!!revertTarget}
        onClose={() => setRevertTarget(null)}
        onConfirm={() => revertTarget && void handleRevert(revertTarget)}
        title={t('versions.revertConfirmTitle', { version: revertTarget?.versionNumber ?? '' })}
        description={[
          t('versions.revertConfirmBody', { version: revertTarget?.versionNumber ?? '' }),
          ...(hasUnsavedChanges ? [t('versions.revertUnsaved')] : []),
        ].join(' ')}
        confirmLabel={reverting ? t('versions.reverting') : t('versions.revertSubmit')}
        cancelLabel={t('versions.revertCancel')}
        busy={reverting}
      />
    </div>
  );
}
