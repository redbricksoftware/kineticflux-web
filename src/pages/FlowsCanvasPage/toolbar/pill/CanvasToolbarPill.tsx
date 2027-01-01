import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ellipsis, Check, KeyRound, Undo2, Redo2, LayoutGrid, X } from 'lucide-react';
import { Dropdown, DropdownButton, DropdownMenu, DropdownItem } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useRunNodeStatusContext } from '../../runs/RunEventsContext';
import { usePublishedRunInputFields } from '../../hooks/usePublishedRunInputFields';
import { useWebhookRunDialog } from '../../hooks/useWebhookRunDialog';
import { RunWithInputsDialog } from '../../RunWithInputsDialog';
import { RunTestDataDialog } from '../../RunTestDataDialog';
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
  onClearRun?: () => void;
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
    onClearRun,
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
  const {
    webhookTriggers,
    hasWebhookTriggers,
    seedForTrigger,
    asyncSeedForTrigger,
  } = useWebhookRunDialog(orgId, flowId);
  const [runPublishedInputsOpen, setRunPublishedInputsOpen] = useState(false);
  const [runPublishedWebhookOpen, setRunPublishedWebhookOpen] = useState(false);
  const [runPublishedWebhookKey, setRunPublishedWebhookKey] = useState(0);

  async function executeRunPublished(inputs: Record<string, unknown> = {}): Promise<void> {
    const result = await runMutation.mutateAsync({ inputs, mode: 'prod' });
    onRunStarted(result.flowRunId);
  }

  function handleRunPublished(): void {
    if (hasTypedInputs) {
      setRunPublishedInputsOpen(true);
    } else if (hasWebhookTriggers) {
      setRunPublishedWebhookKey((k) => k + 1);
      setRunPublishedWebhookOpen(true);
    } else {
      void executeRunPublished();
    }
  }

  const shownVersionNumber =
    model.chip === 'published'
      ? (publishedVersionNumber ?? draftVersionNumber ?? null)
      : (draftVersionNumber ?? publishedVersionNumber ?? null);

  const versionText = shownVersionNumber != null ? t('pill.versionBadge', { version: shownVersionNumber }) : null;

  const chipNode: ReactNode = (() => {
    if (!model.chip && !versionText) return null;
    const chip = model.chip as Exclude<PillChip, null> | null;
    const tone: 'amber' | 'blue' | 'green' | 'muted' = chip ? CHIP_TONE[chip] : 'muted';
    const labelText =
      chip === 'saved'
        ? t('dataMapper.saved')
        : chip === 'running'
          ? t('pill.chip.running')
          : chip === 'unsaved'
            ? t('pill.chip.unsaved')
            : chip === 'draft'
              ? t('pill.chip.draft')
              : chip === 'draftAhead'
                ? t('pill.chip.draftAhead')
                : chip === 'published'
                  ? t('pill.chip.published')
                  : chip === 'viewOnly'
                    ? t('pill.chip.viewOnly')
                    : null;
    const fullTitle = [versionText, labelText].filter(Boolean).join(' · ');
    return (
      <PillStatusChip
        tone={tone}
        pulse={chip === 'running'}
        title={fullTitle || undefined}
        className="max-w-[7.5rem] xl:max-w-[14rem] 2xl:max-w-none"
      >
        {versionText && (
          <span data-testid="pill-version-badge" className="shrink-0 font-mono">
            {versionText}
          </span>
        )}
        {versionText && labelText && (
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
        )}
        {chip === 'saved' && <Check size={12} className="shrink-0" />}
        {labelText && <span className="truncate">{labelText}</span>}
      </PillStatusChip>
    );
  })();

  const terminalRunChipNode: ReactNode =
    activeFlowRunId != null && (runStatus === 'cancelled' || runStatus === 'succeeded') ? (
      <PillStatusChip
        tone={runStatus === 'cancelled' ? 'muted' : 'green'}
        data-testid={runStatus === 'cancelled' ? 'run-cancelled-pill' : 'run-finished-pill'}
        className="shrink-0"
      >
        <span>{runStatus === 'cancelled' ? t('run.cancelled') : t('run.finished')}</span>
        {onClearRun && (
          // eslint-disable-next-line no-restricted-syntax -- inline dismiss icon inside status chip
          <button
            type="button"
            data-testid="clear-run-button"
            title={t('run.clear')}
            aria-label={t('run.clear')}
            onClick={onClearRun}
            className="-mr-0.5 ml-0.5 inline-flex shrink-0 items-center justify-center rounded-full p-0.5 hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:bg-white/20"
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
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
            className="hidden max-w-[9rem] truncate px-1.5 text-xs font-medium text-fg xl:inline-block xl:text-sm 2xl:max-w-[14rem]"
          >
            {flow.name}
          </span>
          <span
            data-testid="pill-divider"
            aria-hidden="true"
            className="mx-0.5 hidden h-5 w-px shrink-0 self-center bg-black/10 dark:bg-white/15 xl:mx-1 xl:inline-block xl:h-6"
          />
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
          {model.overflow.includes('proServices') && (
            <DropdownItem data-testid="request-pro-services-button" onClick={onRequestProServices}>
              {t('canvas.requestProServices')}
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
      {chipNode}
      {terminalRunChipNode}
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

      {!hasTypedInputs && runPublishedWebhookOpen && hasWebhookTriggers && (
        <RunTestDataDialog
          key={runPublishedWebhookKey}
          open={runPublishedWebhookOpen}
          flowId={flowId}
          triggers={webhookTriggers}
          seedForTrigger={seedForTrigger}
          asyncSeedForTrigger={asyncSeedForTrigger}
          title={t('canvas.run.webhookDialog.title')}
          description={t('canvas.run.webhookDialog.description')}
          submitLabel={t('canvas.run')}
          onSendEmpty={() => {
            setRunPublishedWebhookOpen(false);
            void executeRunPublished({});
          }}
          onSubmit={(values) => {
            setRunPublishedWebhookOpen(false);
            void executeRunPublished(values);
          }}
          onClose={() => setRunPublishedWebhookOpen(false)}
        />
      )}
    </PillContainer>
  );
}
