import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ellipsis, Check, KeyRound, Undo2, Redo2, LayoutGrid } from 'lucide-react';
import { Dropdown, DropdownButton, DropdownMenu, DropdownItem } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from '../../runs/RunEventsContext';
import { usePublishedRunInputFields } from '../../hooks/usePublishedRunInputFields';
import { RunWithInputsDialog } from '../../RunWithInputsDialog';
import { LockToggle } from '../../LockToggle';
import { PublishButton } from '../../PublishButton';
import { TestRunButton } from '../../TestRunButton';
import { RunButton } from '../../RunButton';
import { StopButton } from '../../StopButton';
import { AssistToggleButton } from '../AssistToggleButton';
import { UpdateComponentsButton } from '../UpdateComponentsButton';
import { SettingsDrawerTrigger } from '../SettingsDrawer/SettingsDrawerTrigger';
import { FlowTodosButton } from '../FlowTodosButton';
import { PillContainer, PillDivider, PillQuietButton, PillCtaButton, PillStatusChip } from './pillAtoms';
import { deriveToolbarModel, type PillChip, type ToolbarFlags } from './deriveToolbarModel';

/**
 * Composes the adaptive floating pill toolbar for FlowsCanvasPage.
 * Spec: meta/docs/superpowers/specs/2026-07-10-canvas-toolbar-adaptive-pill-design.md
 *
 * This component owns visibility/emphasis (via deriveToolbarModel) and the
 * ⋯ overflow menu + "Saved ✓" transient + run-published overflow action.
 * All other behavior (mutations, dialogs, permission guards) stays in the
 * existing behavior components (PublishButton, TestRunButton, RunButton,
 * StopButton, LockToggle, SettingsDrawerTrigger, AssistToggleButton,
 * UpdateComponentsButton) — only their outer skin changed to pill atoms.
 */

export interface CanvasToolbarPillProps {
  orgId: string;
  flowId: string;
  flow: { isActive: boolean; name?: string } | undefined;
  mode: 'edit' | 'readOnly';
  dirty: boolean;
  saving: boolean;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  draftVersionNumber?: number | null;
  publishedVersionNumber?: number | null;
  activeFlowRunId: string | null;
  isReadOnly: boolean;
  isLocked: boolean;
  lockedByUserId: string | null;
  lockedByName?: string | null;
  lockedAt: Date | null;
  currentUserId: string;
  canEdit: boolean;
  canPublish: boolean;
  canExecute: boolean;
  canForceUnlock: boolean;
  canCreatePlatformTemplate: boolean;
  canSubmitProServiceQuote: boolean;
  authSectionsPresent: boolean;
  authPanelOpen: boolean;
  onToggleAuth: () => void;
  depsPaneOpen: boolean;
  onToggleDeps: () => void;
  /** Resolves `true` on save success, `false` on failure (WEB-BUG-003) —
   *  forwarded as-is to RunButton/TestRunButton so they can gate the run. */
  onSave: () => Promise<boolean>;
  onRunStarted: (flowRunId: string) => void;
  onPublished: (neverRunIds: string[]) => void;
  onPublishFailed: (nodeIds: string[]) => void;
  onSelectNode?: (nodeId: string) => void;
  onUpgraded: () => void;
  onCreateTemplate: () => void;
  onRequestProServices: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onTidyUp?: () => void;
  canTidyUp?: boolean;
  settingsProps: React.ComponentProps<typeof SettingsDrawerTrigger>;
}

const CHIP_TONE: Record<Exclude<PillChip, null>, 'amber' | 'blue' | 'green' | 'muted'> = {
  unsaved: 'amber',
  saved: 'green',
  draft: 'blue',
  draftAhead: 'blue',
  published: 'green',
  running: 'blue',
  viewOnly: 'muted',
};

export function CanvasToolbarPill(props: CanvasToolbarPillProps) {
  const {
    orgId,
    flowId,
    flow,
    dirty,
    saving,
    draftVersionId,
    publishedVersionId,
    draftVersionNumber,
    publishedVersionNumber,
    activeFlowRunId,
    isReadOnly,
    isLocked,
    lockedByUserId,
    lockedByName,
    lockedAt,
    currentUserId,
    canEdit,
    canPublish,
    canExecute,
    canForceUnlock,
    canCreatePlatformTemplate,
    canSubmitProServiceQuote,
    authSectionsPresent,
    authPanelOpen,
    onToggleAuth,
    depsPaneOpen,
    onToggleDeps,
    onSave,
    onRunStarted,
    onPublished,
    onPublishFailed,
    onSelectNode,
    onUpgraded,
    onCreateTemplate,
    onRequestProServices,
    canUndo = false,
    canRedo = false,
    onUndo,
    onRedo,
    onTidyUp,
    canTidyUp = false,
    settingsProps,
  } = props;

  const { t } = useTranslation('canvas');
  const { runStatus, connectionStatus } = useRunNodeStatusContext();
  const running = activeFlowRunId != null && runStatus === 'running';
  const isActive = flow?.isActive ?? true;

  // "Saved ✓" transient: fires once when a save just completed (saving flips
  // true → false while clean), stays true for ~2s before yielding to the
  // next lifecycle chip. wasSaving starts false — accurate for the real
  // initial `saving` prop (always false at mount), so the first genuine
  // saving→!saving transition is never skipped.
  const [justSaved, setJustSaved] = useState(false);
  const wasSavingRef = useRef(false);
  useEffect(() => {
    const wasSaving = wasSavingRef.current;
    wasSavingRef.current = saving;
    if (wasSaving && !saving && !dirty) {
      setJustSaved(true);
      const timer = setTimeout(() => setJustSaved(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [saving, dirty]);

  const flags: ToolbarFlags = {
    hasFlow: flow !== undefined,
    dirty,
    saving,
    justSaved,
    draftVersionId,
    publishedVersionId,
    running,
    isReadOnly,
    canEdit,
    canPublish,
    canExecute,
    canForceUnlock,
    canCreatePlatformTemplate,
    canSubmitProServiceQuote,
    authSectionsPresent,
  };
  const model = deriveToolbarModel(flags);

  // Run-published overflow action — mirrors RunButton.executeRun exactly,
  // including its mode:'prod'-correct normalized-first input source.
  const runMutation = useRunFlow(orgId, flowId);
  const { inputFields, hasTypedInputs } = usePublishedRunInputFields(orgId, flowId);
  const [runPublishedInputsOpen, setRunPublishedInputsOpen] = useState(false);

  async function executeRunPublished(inputs: Record<string, unknown> = {}): Promise<void> {
    const result = await runMutation.mutateAsync({ inputs, mode: 'prod' });
    onRunStarted(result.flowRunId);
  }

  function handleRunPublished(): void {
    if (hasTypedInputs) {
      setRunPublishedInputsOpen(true);
    } else {
      void executeRunPublished();
    }
  }

  const chipNode: ReactNode = model.chip
    ? (() => {
        const chip = model.chip as Exclude<PillChip, null>;
        const tone = CHIP_TONE[chip];
        if (chip === 'saved') {
          return (
            <PillStatusChip tone={tone}>
              <Check size={12} /> {t('dataMapper.saved')}
            </PillStatusChip>
          );
        }
        const labelKey =
          chip === 'running'
            ? 'pill.chip.running'
            : chip === 'unsaved'
              ? 'pill.chip.unsaved'
              : chip === 'draft'
                ? 'pill.chip.draft'
                : chip === 'draftAhead'
                  ? 'pill.chip.draftAhead'
                  : chip === 'published'
                    ? 'pill.chip.published'
                    : 'pill.chip.viewOnly';
        return (
          <PillStatusChip tone={tone} pulse={chip === 'running'}>
            {t(labelKey)}
          </PillStatusChip>
        );
      })()
    : null;

  // RES-WEB-3a: on an SSE/gateway outage mid-run, vertex border colors freeze
  // with zero user-facing signal (resilience audit §3) — this is the fix,
  // mirroring the admin Template-Editor's RunStatusStrip pattern for the
  // canvas. Shown ONLY while running AND the stream isn't proven healthy —
  // the common healthy case renders nothing extra next to the existing
  // "Running…" chip. 'error' means the stream gave up for good (WEB-SEC-002's
  // 401-retry cap, etc.) — the REST resync fallback (useRunEvents.ts) is what
  // actually keeps the canvas converging on the true state at that point, so
  // the dot stops pulsing (nothing left to actively retry) while the chip
  // itself stays up as a persistent "you're not live" signal.
  const shownVersionNumber =
    model.chip === 'published'
      ? (publishedVersionNumber ?? draftVersionNumber ?? null)
      : (draftVersionNumber ?? publishedVersionNumber ?? null);

  const versionBadgeNode: ReactNode =
    shownVersionNumber != null ? (
      <span
        data-testid="pill-version-badge"
        className="rounded-full bg-black/5 px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground dark:bg-white/10"
      >
        {t('pill.versionBadge', { version: shownVersionNumber })}
      </span>
    ) : null;

  const cancelledChipNode: ReactNode =
    activeFlowRunId != null && runStatus === 'cancelled' ? (
      <PillStatusChip tone="muted" data-testid="run-cancelled-pill">
        {t('run.cancelled')}
      </PillStatusChip>
    ) : null;

  const streamChipNode: ReactNode =
    running && connectionStatus !== 'connected'
      ? (() => {
          const labelKey =
            connectionStatus === 'error'
              ? 'pill.chip.streamLost'
              : connectionStatus === 'reconnecting'
                ? 'pill.chip.streamReconnecting'
                : 'pill.chip.streamConnecting';
          return (
            <PillStatusChip tone="amber" pulse={connectionStatus !== 'error'} data-testid="pill-stream-status-chip">
              {t(labelKey)}
            </PillStatusChip>
          );
        })()
      : null;

  const ctaNode: ReactNode = (() => {
    switch (model.cta) {
      case 'save':
        return (
          <PillCtaButton
            data-testid="save-button"
            disabled={!dirty || saving}
            onClick={() => void onSave()}
          >
            {saving ? t('run.toHere.saving') : t('modal.save')}
          </PillCtaButton>
        );
      case 'publish':
        return (
          <PublishButton
            orgId={orgId}
            flowId={flowId}
            dirty={dirty}
            draftVersionId={draftVersionId}
            publishedVersionId={publishedVersionId}
            canPublish={canPublish}
            onPublished={onPublished}
            onPublishFailed={onPublishFailed}
            onSelectNode={onSelectNode}
          />
        );
      case 'run':
        return (
          <RunButton
            appearance="cta"
            flow={{ flowId, isActive }}
            orgId={orgId}
            canExecute={canExecute}
            dirty={dirty}
            publishedVersionId={publishedVersionId}
            onStarted={onRunStarted}
          />
        );
      case 'stop':
        return <StopButton activeFlowRunId={activeFlowRunId} orgId={orgId} canExecute={canExecute} />;
      default:
        return null;
    }
  })();

  return (
    <PillContainer>
      {flow?.name && (
        <>
          <span
            data-testid="canvas-flow-name"
            title={flow.name}
            className="max-w-[10rem] truncate px-2 text-xs font-medium text-fg xl:max-w-[14rem] xl:text-sm"
          >
            {flow.name}
          </span>
          <PillDivider />
        </>
      )}
      {/* Section A — static utilities */}
      {model.showLock && (
        <LockToggle
          orgId={orgId}
          flowId={flowId}
          isLocked={isLocked}
          lockedByUserId={lockedByUserId}
          lockedByName={lockedByName}
          lockedAt={lockedAt}
          currentUserId={currentUserId}
          canForceUnlock={canForceUnlock}
          canEdit={canEdit}
        />
      )}
      {model.showSettings && <SettingsDrawerTrigger {...settingsProps} />}
      {!isReadOnly && canEdit && onUndo && onRedo && (
        <>
          <PillQuietButton
            iconOnly
            disabled={!canUndo}
            aria-label={t('canvas.undo')}
            title={t('canvas.undo')}
            data-testid="canvas-undo-button"
            onClick={onUndo}
          >
            <Undo2 className="h-4 w-4" />
          </PillQuietButton>
          <PillQuietButton
            iconOnly
            disabled={!canRedo}
            aria-label={t('canvas.redo')}
            title={t('canvas.redo')}
            data-testid="canvas-redo-button"
            onClick={onRedo}
          >
            <Redo2 className="h-4 w-4" />
          </PillQuietButton>
        </>
      )}
      {!isReadOnly && canEdit && onTidyUp && (
        <PillQuietButton
          iconOnly
          disabled={!canTidyUp}
          aria-label={t('canvas.tidyUp')}
          title={t('canvas.tidyUp')}
          data-testid="canvas-tidy-up-button"
          onClick={onTidyUp}
        >
          <LayoutGrid className="h-4 w-4" />
        </PillQuietButton>
      )}
      {model.showTodos && <FlowTodosButton orgId={orgId} flowId={flowId} canEdit={canEdit} />}
      {model.showAssist && <AssistToggleButton />}
      {model.showAuth && (
        <PillQuietButton
          iconOnly
          active={authPanelOpen}
          aria-pressed={authPanelOpen}
          aria-label={t('pill.authToggle')}
          title={t('pill.authToggle')}
          data-testid="auth-panel-toggle"
          onClick={onToggleAuth}
        >
          <KeyRound className="h-4 w-4" />
        </PillQuietButton>
      )}
      {model.showProServices && (
        <PillQuietButton data-testid="request-pro-services-button" onClick={onRequestProServices}>
          {t('canvas.requestProServices')}
        </PillQuietButton>
      )}
      <Dropdown>
        <DropdownButton
          as={PillQuietButton}
          iconOnly
          aria-label={t('pill.more')}
          data-testid="pill-overflow-trigger"
        >
          <Ellipsis className="h-4 w-4" />
        </DropdownButton>
        <DropdownMenu anchor="bottom end">
          {model.overflow.includes('dependencies') && (
            <DropdownItem data-testid="deps-pane-toggle" onClick={onToggleDeps}>
              {t('canvas.dependencies')}
              {depsPaneOpen && <Check className="h-4 w-4" />}
            </DropdownItem>
          )}
          {model.overflow.includes('createTemplate') && (
            <DropdownItem data-testid="create-template-button" onClick={onCreateTemplate}>
              {t('canvas.createTemplate')}
            </DropdownItem>
          )}
          {model.overflow.includes('runPublished') && (
            <DropdownItem data-testid="run-published-item" onClick={handleRunPublished}>
              {t('pill.runPublished')}
            </DropdownItem>
          )}
        </DropdownMenu>
      </Dropdown>

      {/* Section B — always-on draft-test action */}
      {model.testButton && (
        <>
          <PillDivider />
          <TestRunButton
            flow={{ flowId, isActive }}
            orgId={orgId}
            canExecute={canExecute}
            canEdit={canEdit}
            dirty={dirty}
            onSave={onSave}
            onStarted={onRunStarted}
          />
        </>
      )}

      <PillDivider />

      {/* Section C — dynamic status + one action */}
      {model.updatesAllowed && <UpdateComponentsButton onUpgraded={onUpgraded} dirty={dirty} />}
      {versionBadgeNode}
      {chipNode}
      {cancelledChipNode}
      {streamChipNode}
      {ctaNode}
      {model.showQuietRun && (
        <RunButton
          appearance="quiet"
          flow={{ flowId, isActive }}
          orgId={orgId}
          canExecute={canExecute}
          dirty={dirty}
          publishedVersionId={publishedVersionId}
          onStarted={onRunStarted}
        />
      )}

      {hasTypedInputs && (
        <RunWithInputsDialog
          key={inputFields.map((f) => f.name).join(',')}
          open={runPublishedInputsOpen}
          fields={inputFields}
          onSubmit={async (values) => {
            await executeRunPublished(values);
            setRunPublishedInputsOpen(false);
          }}
          onClose={() => setRunPublishedInputsOpen(false)}
        />
      )}
    </PillContainer>
  );
}
