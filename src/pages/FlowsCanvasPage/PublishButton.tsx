import { useContext, useMemo, useState } from 'react';
import { dateTimeOrNull } from '@/lib/format/dateTime';
import { useQueryClient } from '@tanstack/react-query';
import { Upload, AlertTriangle, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { Banner, CancelButton, Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle, PrimaryButton } from '@/components/ui';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { usePublishFlow } from '@/api/flows/usePublishFlow';
import { useAlertStore } from '@/stores/alertStore';
import { refusalReasonOf } from '@/lib/httpError';
import { formatNeverRuns, formatValidationError, lockedByText } from '@/lib/saveErrors';
import { stepNames } from '@/lib/stepNames';
import { withModelSource } from '@/lib/tierBadge';
import { flowQueryKey, useFlow } from '@/api/flows/useFlow';
import { useComponentManifests } from '@/hooks/useComponentManifests';
import { reportError } from '@/lib/reportError';
import { computeMissingRequiredInputs } from './nodes/nodeCompleteness';
import { wiredInputsOf } from './canvasHelpers';
import { collectFlowPreflightWarnings } from './preRunValidation';
import { PillCtaButton } from './toolbar/pill/pillAtoms';
import { useAuthStore } from '@/auth/authStore';
import type { FlowVersionConflict } from './SaveConflictDialog';
import { ShownVersionContext } from './shownVersionContext';
import { resolveFlowGraph } from './useCanvasVersionSeed';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Props {
  orgId: string;
  flowId: string;
  /** True when in-memory canvas !== last server save */
  dirty: boolean;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  /** FLOW_PUBLISH permission */
  canPublish: boolean;
  /** Called after a successful publish, with the ids of the steps that can never run. */
  onPublished?: (neverRunIds: string[]) => void;
  /**
   * Called when publish fails with a 422 carrying a ValidationError[] array.
   * Receives the unique set of nodeIds that have errors so the canvas can
   * highlight them.
   */
  onPublishFailed?: (nodeIds: string[]) => void;
  /** Jumps to and highlights a step flagged by pre-flight validation. */
  onSelectNode?: (nodeId: string) => void;
}

type PublishState = 'unsaved' | 'unpublished' | 'published';

function computePublishState(
  dirty: boolean,
  draftVersionId: string | null,
  publishedVersionId: string | null,
): PublishState {
  if (dirty) return 'unsaved';
  if (draftVersionId !== publishedVersionId) return 'unpublished';
  return 'published';
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PublishButton({
  orgId,
  flowId,
  dirty,
  draftVersionId,
  publishedVersionId,
  canPublish,
  onPublished,
  onPublishFailed,
  onSelectNode,
}: Props) {
  const { t } = useTranslation('canvas');
  const publish = usePublishFlow(orgId, flowId);
  // svc publishes what is saved, so the names are those of the saved flow.
  const { data: flow } = useFlow(orgId, flowId);
  const { data: manifests } = useComponentManifests(orgId);
  const push = useAlertStore((s) => s.push);
  const qc = useQueryClient();
  const currentUserId = useAuthStore((s) => s.user?.userId);
  const shownVersion = useContext(ShownVersionContext);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // What was on the screen when the person chose to publish. Behind the dialog a version of somebody else can arrive.
  const [chosenVersionId, setChosenVersionId] = useState<string | null>(null);

  const missingByStep = useMemo(() => {
    if (!flow || !manifests) return [];
    const graph = resolveFlowGraph(flow);
    if (!graph) return [];
    const nodes = graph.nodes ?? [];
    const edges = graph.edges ?? [];
    const manifestById = new Map(manifests.map((m) => [m.componentId, m]));
    const nameOf = stepNames(nodes, manifests);
    const items: Array<{ nodeId: string; stepName: string; fields: string[] }> = [];
    for (const node of nodes) {
      const data = (node.data ?? {}) as Record<string, unknown>;
      const componentId = typeof data.componentId === 'string' ? data.componentId : '';
      const manifest = manifestById.get(componentId);
      if (!manifest || !Array.isArray(manifest.inputs)) continue;
      const missing = computeMissingRequiredInputs(
        manifest,
        withModelSource(manifest.name, data),
        wiredInputsOf(node.id, edges),
      );
      if (missing.length > 0) {
        items.push({
          nodeId: node.id,
          stepName: nameOf(node.id),
          fields: missing.map((m) => m.displayName),
        });
      }
    }
    return items;
  }, [flow, manifests]);

  const preflightWarnings = useMemo(() => {
    if (!flow || !manifests) return [];
    const graph = resolveFlowGraph(flow);
    if (!graph) return [];
    return collectFlowPreflightWarnings(graph.nodes ?? [], graph.edges ?? [], manifests);
  }, [flow, manifests]);

  if (!canPublish) return null;

  const state = computePublishState(dirty, draftVersionId, publishedVersionId);
  const isFirstPublish = publishedVersionId === null;

  const isDisabled = publish.isPending || state === 'unsaved' || state === 'published';

  let icon: React.ReactNode;
  let label: string;
  let title: string | undefined;

  if (publish.isPending) {
    icon = <Upload size={12} />;
    label = t('publish.pendingLabel');
  } else if (state === 'unsaved') {
    icon = <AlertTriangle size={12} />;
    label = t('publish.saving');
    title = t('publish.savingTooltip');
  } else if (state === 'unpublished') {
    icon = <Upload size={12} />;
    label = isFirstPublish ? t('publish.firstLabel') : t('publish.draftLabel');
  } else {
    icon = <Check size={12} />;
    label = t('publish.publishedLabel');
    title = t('publish.publishedTooltip');
  }

  async function handlePublish(): Promise<void> {
    const nameOf = stepNames((flow && resolveFlowGraph(flow)?.nodes) ?? [], manifests);
    try {
      const { warnings = [] } = await publish.mutateAsync(chosenVersionId ?? undefined);
      // Filtered, because svc may learn other warnings before this file does.
      const neverRuns = warnings.filter((w) => w.code === 'STEP_NEVER_RUNS');
      const triggersOff = warnings.filter((w) => w.code === 'TRIGGER_SWITCHED_OFF');
      if (neverRuns.length === 0 && triggersOff.length === 0) {
        push({ variant: 'success', title: t('publish.success') });
      }
      if (neverRuns.length > 0) {
        push({
          variant: 'warning',
          title: t('publish.neverRuns', { count: neverRuns.length }),
          description: neverRuns.map((w) => formatNeverRuns(w, t, nameOf)).join(' '),
          ttl: null,
        });
      }
      if (triggersOff.length > 0) {
        push({
          variant: 'warning',
          title: t('publish.triggersOff', { count: triggersOff.length }),
          description: triggersOff.map((w) => t('publish.triggerOff', { nodeId: nameOf(w.nodeId) })).join(' '),
          ttl: null,
        });
      }
      onPublished?.(neverRuns.map((w) => w.nodeId));
    } catch (err) {
      // BUG-QA-3: the payload used to be typed as `Array<{ nodeId?: string }>`,
      // which discarded code/inputName/referencedNodeId AT THE TYPE LEVEL — all
      // the user ever saw was "N nodes have validation errors", and the node
      // config panel showed nothing wrong. The save path already does this
      // right (FlowsCanvasPage handleSave -> formatValidationError); mirror it,
      // and record the raw payload in the error console so the full server
      // detail survives the toasts auto-dismissing.
      const ax = err as { response?: { data?: { code?: string; errors?: ValidationError[]; lockedByName?: string | null } } };
      if (ax?.response?.data?.code === 'FLOW_VERSION_STALE') {
        // Nothing here is unsaved, so the canvas takes over the newer version when it is loaded.
        void qc.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
        const { updatedByUserId, updatedByName, updatedAt } = ax.response.data as FlowVersionConflict;
        const when = dateTimeOrNull(updatedAt);
        const byMe = updatedByUserId != null && updatedByUserId === currentUserId;
        push({
          variant: 'warning',
          title: t('publish.stale'),
          description: [
            byMe
              ? t('publish.stale.byMe')
              : t(when ? 'publish.stale.byWithTime' : 'publish.stale.by', { who: updatedByName ?? t('saveConflict.unknownUser'), when }),
            t('publish.stale.next'),
          ].join(' '),
          ttl: null,
        });
        return;
      }
      if (ax?.response?.data?.code === 'FLOW_LOCKED') {
        push({ variant: 'error', title: t('publish.locked'), description: lockedByText(ax.response.data.lockedByName, t), ttl: null });
        return;
      }
      const errs = ax?.response?.data?.errors ?? [];
      const nodeIds = Array.from(
        new Set(
          errs
            .map((e) => (e as { nodeId?: string }).nodeId)
            .filter((id): id is string => typeof id === 'string'),
        ),
      );
      if (errs.length > 0) {
        reportError({ id: 'canvas.publish', boundary: 'publish', error: err, toast: false });
        for (const e of errs) {
          push({ variant: 'error', title: formatValidationError(e, t, nameOf) });
        }
        if (nodeIds.length > 0) onPublishFailed?.(nodeIds);
      } else {
        // No structured errors (network, 500): keep the existing
        // copy but route it through reportError so the toast carries a
        // "Show details" affordance into the error console.
        reportError({
          id: 'canvas.publish',
          boundary: 'publish',
          error: err,
          summaryOverride: [t('publish.failed'), refusalReasonOf(err, t)].filter(Boolean).join(' '),
        });
      }
    } finally {
      setConfirmOpen(false);
    }
  }

  return (
    <>
      <PillCtaButton
        data-testid="publish-button"
        data-state={state}
        disabled={isDisabled}
        aria-label={label}
        title={title}
        onClick={() => {
          if (!canBeSaved()) {
            push({ variant: 'error', title: t('canvas.unreadableField.publish') });
            return;
          }
          setChosenVersionId(shownVersion?.() ?? draftVersionId);
          setConfirmOpen(true);
        }}
      >
        {icon}
        {label}
      </PillCtaButton>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>{isFirstPublish ? t('publish.confirmFirstTitle') : t('publish.confirmTitle')}</DialogTitle>
        <DialogDescription>{isFirstPublish ? t('publish.confirmFirstBody') : t('publish.confirmBody')}</DialogDescription>
        {(missingByStep.length > 0 || preflightWarnings.length > 0) && (
          <DialogBody className="space-y-3">
            {missingByStep.length > 0 && (
              <Banner intent="warning" title={t('publish.preflightMissingTitle', { count: missingByStep.length })}>
                <ul className="mt-1 space-y-1 text-xs">
                  {missingByStep.map((item) => (
                    <li key={item.nodeId} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{t('publish.preflightMissingStep', { step: item.stepName, fields: item.fields.join(', ') })}</span>
                      {onSelectNode && (
                        // eslint-disable-next-line no-restricted-syntax -- inline jump link inside warning banner
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmOpen(false);
                            onSelectNode(item.nodeId);
                          }}
                          className="font-medium underline underline-offset-2 hover:opacity-80"
                        >
                          {t('publish.preflightJumpToStep')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
            {preflightWarnings.length > 0 && (
              <Banner intent="warning" title={t('publish.preflightIssuesTitle', { count: preflightWarnings.length })}>
                <ul className="mt-1 space-y-1 text-xs">
                  {preflightWarnings.map((item) => {
                    const details = [
                      item.invalidUrls.length > 0 && t('publish.preflightInvalidUrl', { fields: item.invalidUrls.join(', ') }),
                      item.invalidJsTargets.length > 0 && t('publish.preflightInvalidJs', { fields: item.invalidJsTargets.join(', ') }),
                    ].filter(Boolean).join('; ');
                    return (
                      <li key={item.nodeId} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{t('publish.preflightIssueStep', { step: item.stepName, details })}</span>
                        {onSelectNode && (
                          // eslint-disable-next-line no-restricted-syntax -- inline jump link inside warning banner
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmOpen(false);
                              onSelectNode(item.nodeId);
                            }}
                            className="font-medium underline underline-offset-2 hover:opacity-80"
                          >
                            {t('publish.preflightJumpToStep')}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Banner>
            )}
          </DialogBody>
        )}
        <DialogActions>
          <CancelButton onClick={() => setConfirmOpen(false)}>{t('publish.confirmCancel')}</CancelButton>
          <PrimaryButton onClick={() => void handlePublish()} disabled={publish.isPending}>
            {publish.isPending ? t('publish.pendingLabel') : t('publish.confirmSubmit')}
          </PrimaryButton>
        </DialogActions>
      </Dialog>
    </>
  );
}
