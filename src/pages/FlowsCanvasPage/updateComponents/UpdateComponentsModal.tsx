import { useRef, useState } from 'react';
import { useReactFlow, type Node } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import type { FlowComponentDriftReportDTO } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { AlertTriangle, X } from 'lucide-react';
import { useUpgradePreview, useUpgradeSteps, type StepGraph, type StepUpgrade, type UpgradeAnswers, type UpgradeStatus } from '@/api/flows/componentUpgrade';
import { refusalReasonOf } from '@/lib/httpError';
import { lostIn } from './lostIn';
import { StepPreview } from './StepPreview';
import { takeUpgrade, undoUpgrade, type BeforeUpgrade } from './takeUpgrade';
import { useTranslatedManifests } from '@/hooks/useTranslatedManifests';
import { PublishButton } from '../PublishButton';
import { IconButton, LoadFailed, PrimaryButton, CancelButton, Dialog, SecondaryButton } from '@/components/ui';
import { useSecretRefs } from '@/api/secret-refs/useSecretRefs';
import { isUuid } from '@/lib/uuid';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';

interface Props {
  report: FlowComponentDriftReportDTO;
  initialVertexId?: string;
  onClose: () => void;
  /** Called when at least one upgrade was applied, so the parent can mark the flow dirty. */
  onUpgraded?: () => void;
  /** Canvas dirty state (in-memory != last save) — gates the inline Publish so it
   *  can never publish a stale draft (shows "Save first" until the upgrade is saved). */
  dirty?: boolean;
}

const NO_ANSWERS: UpgradeAnswers = { decisions: {}, unstamped: {} };

/** What the list says of a step that "Upgrade all" leaves out. */
const LIST_TEXT: Readonly<Record<Exclude<UpgradeStatus, 'upgraded'>, string>> = {
  decide: 'updateComponents.needsInput',
  review: 'updateComponents.needsInput',
  unstamped: 'updateComponents.unstamped.short',
  newer: 'updateComponents.newer.short',
  failed: 'updateComponents.failed.short',
};

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

/**
 * What the update of old steps would do, asked of svc, which does the same as a run (D122). A step is
 * updated on the canvas only when all its values fit; before that the person answers what svc cannot know.
 */
export function UpdateComponentsModal({ report, initialVertexId, onClose, onUpgraded, dirty = false }: Props) {
  const { t } = useTranslation(['canvas', 'errors']);
  const rf = useReactFlow<Node<ComponentNodeData>>();
  const manifestsById = useTranslatedManifests();
  const orgId = useActiveOrgId() ?? '';
  const { id: flowId = '' } = useParams<{ id: string }>();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canPublish = hasPermission(orgId, PermissionENUM.FLOW_PUBLISH);
  const publishedBehind = report.published.drift;
  const publishedBreaking = publishedBehind.some((r) => r.hasBreaking);

  const [selectedId, setSelectedId] = useState<string | undefined>(initialVertexId);
  const [answers, setAnswers] = useState(NO_ANSWERS);
  const [revision, setRevision] = useState(0);
  const [undos, setUndos] = useState<BeforeUpgrade[]>([]);
  const [error, setError] = useState<string | null>(null);
  // ReactFlow is controlled by the parent page, so rf.getNodes() still holds the
  // pre-update graph during the render immediately after rf.setNodes(). Hold the
  // just-computed graph here so the preview query sees it without waiting or refetching.
  const previewGraphRef = useRef<StepGraph | null>(null);

  const liveGraphOf = (): StepGraph => ({ nodes: rf.getNodes(), edges: rf.getEdges() });
  const previewGraphOf = (): StepGraph => previewGraphRef.current ?? liveGraphOf();
  const preview = useUpgradePreview(orgId, flowId, previewGraphOf, answers, revision);
  const update = useUpgradeSteps(orgId, flowId);
  const isBusy = update.isPending || preview.isFetching;

  const steps = preview.data?.steps ?? [];
  const selected = steps.find((step) => step.nodeId === selectedId) ?? steps[0];
  const ready = steps.filter((step) => step.status === 'upgraded');
  const dataBefore = new Map(preview.data?.sent.nodes.map((node) => [node.id, node.data]));
  const dataAfter = new Map(preview.data?.graph.nodes.map((node) => [node.id, node.data]));
  const loses = (step: StepUpgrade) => lostIn(step, dataBefore.get(step.nodeId)).length > 0;
  const readyButLosing = ready.filter(loses);
  const nameOf = (nodeId: string) => {
    const componentId = dataBefore.get(nodeId)?.componentId;
    return (componentId !== undefined && manifestsById.get(componentId)?.displayName) || nodeId;
  };

  const mayHoldSavedSecret = steps.some((step) => Object.values(dataBefore.get(step.nodeId) ?? {}).some((value) => typeof value === 'string' && isUuid(value)));
  const { data: savedSecrets } = useSecretRefs(mayHoldSavedSecret ? orgId : '');
  const savedSecretNames = savedSecrets && new Map(savedSecrets.map((s) => [s.secretRefId, s.name]));

  function show(next: StepGraph) {
    // Push the pre-change canvas snapshot before mutating ReactFlow nodes so canvas undo restores the prior state.
    onUpgraded?.();
    previewGraphRef.current = next;
    rf.setNodes(next.nodes);
    rf.setEdges(next.edges);
    setRevision((r) => r + 1);
  }

  async function upgrade(which: StepUpgrade[]) {
    setError(null);
    try {
      const answer = await update.mutateAsync({ graph: previewGraphOf(), answers, nodeIds: which.map((step) => step.nodeId) });
      const taken = takeUpgrade(liveGraphOf(), answer);
      if (!taken) {
        previewGraphRef.current = null;
        setError(t('canvas:updateComponents.changedMeanwhile'));
        setRevision((r) => r + 1);
        return;
      }
      if (taken.before.data.size === 0) {
        previewGraphRef.current = null;
        setRevision((r) => r + 1);
        return;
      }
      setUndos((all) => [...all, taken.before]);
      show(taken.next);
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? t('canvas:updateComponents.updateFailed'));
    }
  }

  function undo() {
    const last = undos.at(-1);
    if (!last) return;
    setError(null);
    setUndos(undos.slice(0, -1));
    show(undoUpgrade(previewGraphOf(), last));
  }

  // Catalyst's Dialog (headlessui under the hood) portals to document.body,
  // which is why this modal no longer sizes/centers against the toolbar's
  // transformed ancestor (bug fix — see UpdateComponentsModal.test.tsx). The
  // `!` overrides pin the panel to the original 900px two-pane width and
  // strip Catalyst's default gutter padding so this component's own
  // header/body/footer borders still run edge-to-edge, matching the
  // pre-migration layout exactly (same pattern DataMapperModal uses for its
  // own edge-to-edge chrome).
  return (
    <Dialog
      open
      onClose={onClose}
      aria-label={t('updateComponents.title')}
      className="!max-w-[900px] !p-0"
    >
      <div className="flex flex-col max-h-[80vh] overflow-hidden">
        <header className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">{t('updateComponents.title')}</h2>
          <IconButton
            type="button"
            onClick={onClose}
            aria-label={t('updateComponents.close')}
          >
            <X size={16} />
          </IconButton>
        </header>

        {error && <p role="alert" className="px-4 pt-3 text-sm text-destructive">{error}</p>}
        {preview.isError ? (
          <div className="p-6"><LoadFailed query={preview} title={t('updateComponents.previewFailed')} /></div>
        ) : preview.data === undefined ? (
          <p role="status" className="p-6 text-sm text-muted-fg">{t('updateComponents.checking')}</p>
        ) : !selected ? (
          undos.length > 0 ? (
            <div role="status" className="p-6 text-sm text-fg">{t('updateComponents.allUpdated')}</div>
          ) : (
            <div className="p-6 text-sm text-muted-fg">{t('updateComponents.allUpToDate')}</div>
          )
        ) : (
          <>
            <div className="px-4 pt-3 pb-1">
              <h3 className="text-sm font-semibold">{t('updateComponents.section.draft')}</h3>
            </div>
            <div className="flex-1 grid grid-cols-[280px_1fr] overflow-hidden" aria-busy={isBusy}>
              <ul
                className="border-r overflow-y-auto"
                role="listbox"
                aria-label={t('updateComponents.outdatedList')}
              >
                {steps.map((step) => (
                  <li key={step.nodeId}>
                    {/* eslint-disable-next-line no-restricted-syntax -- aria-selected option inside role="listbox"; must remain native button to carry aria-selected (rule d) */}
                    <button
                      type="button"
                      onClick={() => setSelectedId(step.nodeId)}
                      aria-selected={selected === step}
                      className={`w-full text-left p-3 hover:bg-muted ${selected === step ? 'bg-muted' : ''}`}
                    >
                      <div className="font-medium text-sm">{nameOf(step.nodeId)}</div>
                      <div className="text-xs text-muted-fg flex items-center gap-1">
                        {step.from === null ? t('updateComponents.unstamped.arrow', { to: step.to }) : t('updateComponents.versionArrow', { from: step.from, to: step.to })}
                        {(step.entries.length > 0 || step.status !== 'upgraded' || loses(step)) && (
                          <AlertTriangle size={12} className="text-orange-500" aria-hidden="true" />
                        )}
                        {step.status !== 'upgraded' && <span>{t(LIST_TEXT[step.status])}</span>}
                        {loses(step) && <span>{t('updateComponents.losesValues')}</span>}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="overflow-y-auto p-4">
                <StepPreview
                  key={selected.nodeId}
                  step={selected}
                  live={manifestsById.get(selected.componentId)}
                  before={dataBefore.get(selected.nodeId) ?? { componentId: selected.componentId }}
                  after={dataAfter.get(selected.nodeId) ?? { componentId: selected.componentId }}
                  entries={report.draft.drift.find((row) => row.vertexId === selected.nodeId && row.stampedVersion === selected.from)?.entries ?? selected.entries}
                  organizationId={orgId}
                  savedSecretNames={savedSecretNames}
                  nameOf={nameOf}
                  hasAnswers={answers.decisions[selected.nodeId] !== undefined || answers.unstamped[selected.nodeId] !== undefined}
                  isBusy={isBusy}
                  onAnswer={(input, decision) => setAnswers((now) => ({ ...now, decisions: { ...now.decisions, [selected.nodeId]: { ...now.decisions[selected.nodeId], [input]: decision } } }))}
                  onUnstamped={(made) => setAnswers((now) => ({ ...now, unstamped: { ...now.unstamped, [selected.nodeId]: made } }))}
                  onStartOver={() => setAnswers((now) => ({ decisions: without(now.decisions, selected.nodeId), unstamped: without(now.unstamped, selected.nodeId) }))}
                  onUpgrade={() => void upgrade([selected])}
                />
              </div>
            </div>
          </>
        )}

        {report.published.flowVersionId !== null && publishedBehind.length > 0 && (
          <div className="border-t p-4">
            <h3 className="text-sm font-semibold">{t('updateComponents.section.published')}</h3>
            {publishedBreaking ? (
              <div role="alert" className="mt-2 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-700 dark:bg-red-950 dark:text-red-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle size={14} aria-hidden="true" />
                  {t('updateComponents.publishedBreakingCallout')}
                </div>
                {/* Only offer Publish once the draft is actually ahead of the running
                    version (draft has no drift). Until then the draft must be upgraded +
                    saved first, so show guidance instead of a confusing "Published" button. */}
                <div className="mt-2">
                  {report.draft.drift.length === 0 ? (
                    <PublishButton
                      orgId={orgId}
                      flowId={flowId}
                      dirty={dirty}
                      draftVersionId={report.draft.flowVersionId}
                      publishedVersionId={report.published.flowVersionId}
                      canPublish={canPublish}
                    />
                  ) : (
                    <span className="text-xs text-red-700 dark:text-red-300">
                      {t(
                        steps.length === 0 && undos.length > 0
                          ? 'updateComponents.saveAndPublishAfterUpdate'
                          : 'updateComponents.publishAfterUpgrade',
                      )}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-1 text-xs text-muted-fg">
                {t('updateComponents.publishedBehind', { count: publishedBehind.length })}
              </p>
            )}
          </div>
        )}

        <footer className="flex items-center justify-end gap-2 p-3 border-t">
          {undos.length > 0 && <SecondaryButton type="button" disabled={isBusy} onClick={undo}>{t('updateComponents.undo')}</SecondaryButton>}
          <div className="mr-auto text-xs text-muted-fg">
            {ready.length < steps.length && <p>{t('updateComponents.leftOut', { count: steps.length - ready.length })}</p>}
            {readyButLosing.length > 0 && <p>{t('updateComponents.allLoses', { count: readyButLosing.length })}</p>}
          </div>
          {steps.length === 0 && !preview.isError && preview.data !== undefined ? (
            <PrimaryButton type="button" onClick={onClose}>
              {t('updateComponents.done')}
            </PrimaryButton>
          ) : (
            <>
              <CancelButton type="button" onClick={onClose}>
                {t(undos.length > 0 ? 'updateComponents.close' : 'updateComponents.cancel')}
              </CancelButton>
              <PrimaryButton type="button" disabled={isBusy || preview.isError || ready.length === 0} onClick={() => void upgrade(ready)}>
                {t('updateComponents.upgradeAll')}
              </PrimaryButton>
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}
