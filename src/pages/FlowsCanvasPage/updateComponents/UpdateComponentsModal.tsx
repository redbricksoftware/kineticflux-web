import { useState, type ReactNode } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { Node } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useParams } from 'react-router';
import type { FlowComponentDriftReportDTO, FlowComponentDriftRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { AlertTriangle, Check, Copy, Eye, EyeOff, X } from 'lucide-react';
import { applyUpgrade, type ApplyUpgradeResult, type LostValue } from './applyUpgrade';
import { mayHoldSecret, textOf } from './readableValue';
import { wiredInputsOf } from '../canvasHelpers';
import { ChangelogEntryView } from './ChangelogEntryView';
import { useTranslatedManifests } from '@/hooks/useTranslatedManifests';
import { PublishButton } from '../PublishButton';
import { IconButton, PrimaryButton, CancelButton, Dialog } from '@/components/ui';
import { useSecretRefs } from '@/api/secret-refs/useSecretRefs';
import { isUuid } from '@/lib/uuid';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';

/**
 * Lightweight summary used for the UpgradeNotice banner. We keep only
 * the fields the notice needs — avoiding the `node` field so upgrade
 * does not fabricate a misleading node reference (web-27-F3).
 */
interface UpgradeNoticeSummary {
  requiresReview: string[];
  droppedInputs: string[];
}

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

export function UpdateComponentsModal({ report, initialVertexId, onClose, onUpgraded, dirty = false }: Props) {
  const { t } = useTranslation('canvas');
  const [selectedId, setSelectedId] = useState<string | undefined>(
    initialVertexId ?? report.draft.drift[0]?.vertexId,
  );
  const [remaining, setRemaining] = useState<FlowComponentDriftRow[]>(report.draft.drift);
  /** Last upgrade notice — surfaces requiresReview / droppedInputs to the user. */
  const [lastUpgradeResult, setLastUpgradeResult] = useState<UpgradeNoticeSummary | null>(null);
  /** Steps the last upgrade had to leave as they were. */
  const [skipped, setSkipped] = useState<FlowComponentDriftRow[]>([]);
  const rf = useReactFlow<Node<ComponentNodeData>>();
  // useTranslatedManifests returns a Map<string, ComponentManifestDTO> directly
  const manifestsById = useTranslatedManifests();

  const publishedBehind = report.published.drift;
  const publishedBreaking = publishedBehind.some((r) => r.hasBreaking);
  const orgId = useActiveOrgId() ?? '';
  const { id: flowId = '' } = useParams<{ id: string }>();
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canPublish = hasPermission(orgId, PermissionENUM.FLOW_PUBLISH);

  const selected = remaining.find((r) => r.vertexId === selectedId);

  const mayHoldSavedSecret = remaining.some((row) => {
    const node = rf.getNodes().find((n) => n.id === row.vertexId);
    return node !== undefined && Object.values(node.data).some((value) => typeof value === 'string' && isUuid(value));
  });
  const { data: savedSecrets } = useSecretRefs(mayHoldSavedSecret ? orgId : '');
  const savedSecretNames = savedSecrets && new Map(savedSecrets.map((s) => [s.secretRefId, s.name]));
  const upgraded = (node: Node<ComponentNodeData>, live: ComponentManifestDTO) =>
    applyUpgrade(node, live, wiredInputsOf(node.id, rf.getEdges()), savedSecretNames && new Set(savedSecretNames.keys()));

  /** What each step would lose, and what it needs, told before the update and not after it. */
  const lostBy = new Map<string, LostValue[]>();
  const neededBy = new Map<string, ApplyUpgradeResult['needed']>();
  for (const row of remaining) {
    const live = manifestsById.get(row.componentId);
    const node = rf.getNodes().find((n) => n.id === row.vertexId);
    if (!live || !node) continue;
    const { lost, needed } = upgraded(node, live);
    lostBy.set(row.vertexId, lost);
    neededBy.set(row.vertexId, needed);
  }
  const losesNothing = (row: FlowComponentDriftRow) => !lostBy.get(row.vertexId)?.length;
  const withoutLoss = remaining.filter(losesNothing);
  const neededBySelected = (selected && neededBy.get(selected.vertexId)) || [];
  const lostBySelected = (selected && lostBy.get(selected.vertexId)) || [];

  function upgrade(rows: FlowComponentDriftRow[]) {
    const requiresReview: string[] = [];
    const droppedInputs: string[] = [];
    // The browser may not have the manifest of a component the server reports.
    // Such a step stays in the list and is named, instead of counting as done.
    const notUpgraded = rows.filter((row) => !manifestsById.has(row.componentId));
    let isAnyUpgraded = false;
    for (const row of rows) {
      const live = manifestsById.get(row.componentId);
      const node = rf.getNodes().find((n) => n.id === row.vertexId);
      if (!live || !node) continue;
      const result = upgraded(node, live);
      rf.setNodes((nodes) => nodes.map((n) => (n.id === result.node.id ? result.node : n)));
      requiresReview.push(...result.requiresReview);
      droppedInputs.push(...result.droppedInputs);
      isAnyUpgraded = true;
    }
    setSkipped(notUpgraded);
    setLastUpgradeResult(
      requiresReview.length > 0 || droppedInputs.length > 0 ? { requiresReview, droppedInputs } : null,
    );
    const next = remaining.filter((r) => !rows.includes(r) || notUpgraded.includes(r));
    setRemaining(next);
    if (!next.some((r) => r.vertexId === selectedId)) setSelectedId(next[0]?.vertexId);
    if (isAnyUpgraded) onUpgraded?.();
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

        {remaining.length === 0 ? (
          <div className="p-6 text-sm text-muted-fg">
            {t('updateComponents.allUpToDate')}
            {lastUpgradeResult && (
              <UpgradeNotice result={lastUpgradeResult} t={t} />
            )}
          </div>
        ) : (
          <>
            <div className="px-4 pt-3 pb-1">
              <h3 className="text-sm font-semibold">{t('updateComponents.section.draft')}</h3>
            </div>
            <div className="flex-1 grid grid-cols-[280px_1fr] overflow-hidden">
              <ul
                className="border-r overflow-y-auto"
                role="listbox"
                aria-label={t('updateComponents.outdatedList')}
              >
                {remaining.map((row) => (
                  <li key={row.vertexId}>
                    {/* eslint-disable-next-line no-restricted-syntax -- aria-selected option inside role="listbox"; must remain native button to carry aria-selected (rule d) */}
                    <button
                      type="button"
                      onClick={() => setSelectedId(row.vertexId)}
                      aria-selected={selectedId === row.vertexId}
                      className={`w-full text-left p-3 hover:bg-muted ${
                        selectedId === row.vertexId ? 'bg-muted' : ''
                      }`}
                    >
                      <div className="font-medium text-sm">
                        {manifestsById.get(row.componentId)?.displayName ?? row.componentId}
                      </div>
                      <div className="text-xs text-muted-fg flex items-center gap-1">
                        {t('updateComponents.versionArrow', { from: row.stampedVersion, to: row.liveVersion })}
                        {(row.hasBreaking || !losesNothing(row)) && (
                          <AlertTriangle size={12} className="text-orange-500" aria-hidden="true" />
                        )}
                        {!losesNothing(row) && <span>{t('updateComponents.losesValues')}</span>}
                        {!!neededBy.get(row.vertexId)?.length && <span>{t('updateComponents.needsInput')}</span>}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="overflow-y-auto p-4">
                {lastUpgradeResult && (
                  <UpgradeNotice result={lastUpgradeResult} t={t} />
                )}
                {skipped.length > 0 && (
                  <div
                    role="alert"
                    className="mb-3 rounded border border-orange-300 bg-orange-50 p-3 text-sm text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
                  >
                    {t('updateComponents.skippedNotice')}
                    <ul className="mt-1 list-disc pl-5 text-xs">
                      {skipped.map((row) => (
                        <li key={row.vertexId}>{row.componentId}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {selected && (
                  <>
                    <h3 className="text-base font-semibold mb-3">
                      {manifestsById.get(selected.componentId)?.displayName ?? selected.componentId}
                      {' '}— {t('updateComponents.versionArrow', { from: selected.stampedVersion, to: selected.liveVersion })}
                    </h3>
                    {selected.entries.map((e) => (
                      <ChangelogEntryView key={e.version} entry={e} />
                    ))}
                    {neededBySelected.length > 0 && (
                      <BeforeUpdateNote title={t('updateComponents.needed.title')} hint={t('updateComponents.needed.hint')}>
                        <ul className="mt-1 list-disc pl-5 text-xs">
                          {neededBySelected.map(({ name, label }) => (
                            <li key={name}>{label}</li>
                          ))}
                        </ul>
                      </BeforeUpdateNote>
                    )}
                    {lostBySelected.length > 0 && <LostValues key={selected.vertexId} lost={lostBySelected} savedSecretNames={savedSecretNames} t={t} />}
                    <PrimaryButton
                      type="button"
                      onClick={() => upgrade([selected])}
                      className="mt-3"
                    >
                      {t(lostBySelected.length > 0 ? 'updateComponents.upgradeAndLose' : 'updateComponents.upgradeThis')}
                    </PrimaryButton>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {publishedBehind.length > 0 && (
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
                      {t('updateComponents.publishAfterUpgrade')}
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
          {remaining.length === 0 ? (
            // Nothing left to upgrade (all up to date, or just finished an upgrade):
            // a single enabled "Done" that closes — not a disabled "Upgrade all".
            <PrimaryButton type="button" onClick={onClose}>
              {t('updateComponents.done')}
            </PrimaryButton>
          ) : (
            <>
              {withoutLoss.length < remaining.length && (
                <p className="mr-auto text-xs text-muted-fg">
                  {t('updateComponents.leftOut', { count: remaining.length - withoutLoss.length })}
                </p>
              )}
              <CancelButton type="button" onClick={onClose}>
                {t('updateComponents.cancel')}
              </CancelButton>
              <PrimaryButton type="button" disabled={withoutLoss.length === 0} onClick={() => upgrade(withoutLoss)}>
                {t('updateComponents.upgradeAll')}
              </PrimaryButton>
            </>
          )}
        </footer>
      </div>
    </Dialog>
  );
}

function BeforeUpdateNote({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div
      role="note"
      aria-label={title}
      className="mt-3 rounded border border-orange-300 bg-orange-50 p-3 text-sm text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle size={14} aria-hidden="true" />
        {title}
      </div>
      <p className="mt-1 text-xs">{hint}</p>
      {children}
    </div>
  );
}

/** Shown before the update: the values that it takes away, whole, for afterwards they can be read nowhere. */
function LostValues({ lost, savedSecretNames, t }: { lost: LostValue[]; savedSecretNames: ReadonlyMap<string, string> | undefined; t: TFunction }) {
  /** The id of a saved secret says nothing to anybody. Any other id may have been typed, and is read nowhere afterwards. */
  function savedSecretOf(value: unknown): string | undefined {
    const name = typeof value === 'string' ? savedSecretNames?.get(value) : undefined;
    return name === undefined ? undefined : t('updateComponents.lost.savedSecretNamed', { name });
  }

  return (
    <BeforeUpdateNote title={t('updateComponents.lost.title')} hint={t('updateComponents.lost.hint')}>
      <dl className="mt-2 space-y-1 text-xs">
        {lost.map((row) => (
          <div key={row.name}>
            <dt className="font-medium">{row.label ?? row.name}</dt>
            <dd>{savedSecretOf(row.value) ?? <LostText label={row.label ?? row.name} text={textOf(row.value)} mayBeSecret={row.isSecret || mayHoldSecret(row.name, row.value)} t={t} />}</dd>
          </div>
        ))}
      </dl>
    </BeforeUpdateNote>
  );
}

function LostText({ label, text, mayBeSecret, t }: { label: string; text: string; mayBeSecret: boolean; t: TFunction }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(!mayBeSecret);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false); // the text can still be selected
    }
  }

  return (
    <div className="flex items-start gap-1">
      <div className="min-w-0 flex-1">
        {shown ? (
          // In the tab order, so that the keyboard can scroll it.
          <pre role="region" aria-label={label} tabIndex={0} className="max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono">{text}</pre>
        ) : (
          <span className="font-mono">••••••••</span>
        )}
        {mayBeSecret && <p className="text-[10px]">{t('updateComponents.lost.mayBeSecret')}</p>}
      </div>
      {mayBeSecret && (
        <IconButton type="button" aria-pressed={shown} aria-label={`${t('updateComponents.lost.show')}: ${label}`} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff size={12} /> : <Eye size={12} />}
        </IconButton>
      )}
      <IconButton type="button" onClick={() => void copy()} aria-label={`${copied ? t('input.copied') : t('input.copyToClipboard')}: ${label}`}>
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </IconButton>
    </div>
  );
}

/**
 * Shown after an upgrade when the upgrade dropped inputs or nulled
 * type-incompatible values. Surfaces the breaking-change impact so the user
 * knows which inputs need attention.
 */
function UpgradeNotice({ result, t }: { result: UpgradeNoticeSummary; t: TFunction }) {
  const hasDropped = result.droppedInputs.length > 0;
  const hasReview = result.requiresReview.length > 0;
  if (!hasDropped && !hasReview) return null;
  return (
    <div
      role="alert"
      className="mt-3 rounded border border-orange-300 bg-orange-50 p-3 text-sm dark:border-orange-700 dark:bg-orange-950"
    >
      <div className="flex items-center gap-1.5 font-semibold text-orange-800 dark:text-orange-200">
        <AlertTriangle size={14} aria-hidden="true" />
        {t('updateComponents.upgradeNotice.title')}
      </div>
      {hasDropped && (
        <div className="mt-2">
          <div className="font-medium text-orange-700 dark:text-orange-300">
            {t('updateComponents.upgradeNotice.droppedLabel')}
          </div>
          <ul className="mt-1 list-disc pl-5 text-xs text-orange-800 dark:text-orange-200">
            {result.droppedInputs.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}
      {hasReview && (
        <div className="mt-2">
          <div className="font-medium text-orange-700 dark:text-orange-300">
            {t('updateComponents.upgradeNotice.reviewLabel')}
          </div>
          <ul className="mt-1 list-disc pl-5 text-xs text-orange-800 dark:text-orange-200">
            {result.requiresReview.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
