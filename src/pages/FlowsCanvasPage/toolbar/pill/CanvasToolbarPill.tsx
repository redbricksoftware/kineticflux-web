import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ellipsis, Check, KeyRound, Undo2, Redo2, LayoutGrid, X } from 'lucide-react';
import { Dropdown, DropdownButton, DropdownMenu, DropdownItem } from '@/components/ui';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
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

const HYSTERESIS_PX = 16;
const MAX_COLLAPSE_LEVEL = 8;
const SINGLE_ROW_CENTER_DELTA_PX = 12;

function measureSingleRowWidth(pillEl: HTMLElement): number {
  const pillStyle = getComputedStyle(pillEl);
  const padX = (parseFloat(pillStyle.paddingLeft) || 0) + (parseFloat(pillStyle.paddingRight) || 0);
  const borderX = (parseFloat(pillStyle.borderLeftWidth) || 0) + (parseFloat(pillStyle.borderRightWidth) || 0);
  const gap = parseFloat(pillStyle.columnGap) || parseFloat(pillStyle.gap) || 0;

  let childrenWidth = 0;
  let visibleCount = 0;
  for (const child of Array.from(pillEl.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const cs = getComputedStyle(child);
    if (cs.position === 'absolute' || cs.position === 'fixed') continue;
    const rect = child.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) continue;
    const marginX = (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
    childrenWidth += rect.width + marginX;
    visibleCount += 1;
  }
  if (visibleCount === 0) return 0;
  const totalGap = visibleCount > 1 ? gap * (visibleCount - 1) : 0;
  return Math.ceil(padX + borderX + childrenWidth + totalGap);
}

function hasWrappedChildren(pillEl: HTMLElement): boolean {
  let minCy = Infinity;
  let maxCy = -Infinity;
  let visibleCount = 0;
  for (const child of Array.from(pillEl.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const cs = getComputedStyle(child);
    if (cs.position === 'absolute' || cs.position === 'fixed') continue;
    const rect = child.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) continue;
    const cy = (rect.top + rect.bottom) / 2;
    if (cy < minCy) minCy = cy;
    if (cy > maxCy) maxCy = cy;
    visibleCount += 1;
  }
  return visibleCount > 1 && maxCy - minCy > SINGLE_ROW_CENTER_DELTA_PX;
}

interface CollapseFlags {
  hasFlowName: boolean;
  hasTestButton: boolean;
  hasTidyUp: boolean;
  hasAssist: boolean;
  hasAuth: boolean;
  hasUndoRedo: boolean;
  hasStatusWord: boolean;
}

function isLevelApplicable(level: number, flags: CollapseFlags): boolean {
  switch (level) {
    case 1:
      return flags.hasFlowName;
    case 2:
      return flags.hasTestButton;
    case 3:
      return true;
    case 4:
      return flags.hasTidyUp;
    case 5:
      return flags.hasAssist;
    case 6:
      return flags.hasAuth;
    case 7:
      return flags.hasUndoRedo;
    case 8:
      return flags.hasStatusWord;
    default:
      return false;
  }
}

function nextApplicableLevel(from: number, flags: CollapseFlags): number | null {
  for (let l = from + 1; l <= MAX_COLLAPSE_LEVEL; l += 1) {
    if (isLevelApplicable(l, flags)) return l;
  }
  return null;
}

function prevApplicableLevel(from: number, flags: CollapseFlags): number {
  for (let l = from - 1; l >= 1; l -= 1) {
    if (isLevelApplicable(l, flags)) return l;
  }
  return 0;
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

  const { t, i18n } = useTranslation('canvas');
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
  const hostRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const requiredWidthRef = useRef<Map<number, number>>(new Map());
  const prevContentKeyRef = useRef('');
  const assistAvailable = useAssistAvailability(orgId || undefined).available;
  const assistLayoutMode = useAssistantStore((s) => s.layoutMode);
  const openAssist = useAssistantStore((s) => s.open);
  const closeAssist = useAssistantStore((s) => s.close);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = (rawWidth: number) => {
      const next = Math.floor(rawWidth);
      if (next > 0) setContainerWidth((prev) => (prev === next ? prev : next));
    };
    update(el.getBoundingClientRect().width);
    let rafId: number | null = null;
    let latestWidth = el.getBoundingClientRect().width;
    const ro = new ResizeObserver((entries) => {
      latestWidth = entries[0]?.contentRect.width ?? el.getBoundingClientRect().width;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update(latestWidth);
      });
    });
    ro.observe(el);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) setFontTick((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const shownVersionNumber =
    model.chip === 'published'
      ? (publishedVersionNumber ?? draftVersionNumber ?? null)
      : (draftVersionNumber ?? publishedVersionNumber ?? null);

  const versionText = shownVersionNumber != null ? t('pill.versionBadge', { version: shownVersionNumber }) : null;

  const hasFlowName = Boolean(flow?.name);
  const hasTestButton = Boolean(model.testButton);
  const hasTidyUp = !isReadOnly && canEdit && Boolean(onTidyUp);
  const hasAssist = Boolean(model.showAssist);
  const hasAuth = Boolean(model.showAuth);
  const hasUndoRedo = !isReadOnly && canEdit && Boolean(onUndo && onRedo);
  const hasStatusWord = Boolean(versionText && model.chip);

  const contentKey = [
    i18n.language,
    flow?.name ?? '',
    model.chip ?? '',
    versionText ?? '',
    model.cta ?? '',
    model.testButton ? (dirty ? 'saveTest' : 'test') : '',
    saving ? '1' : '0',
    model.showLock ? '1' : '0',
    model.showSettings ? '1' : '0',
    model.showTodos ? '1' : '0',
    model.showAssist ? '1' : '0',
    model.showAuth ? '1' : '0',
    model.showQuietRun ? '1' : '0',
    model.updatesAllowed ? '1' : '0',
    hasTidyUp ? '1' : '0',
    hasUndoRedo ? '1' : '0',
    activeFlowRunId != null ? runStatus : '',
    running ? connectionStatus : '',
    isLocked ? '1' : '0',
  ].join('|');

  const [collapseState, setCollapseState] = useState<{ key: string; level: number }>({
    key: contentKey,
    level: 0,
  });
  const collapseLevel = collapseState.key === contentKey ? collapseState.level : 0;

  useLayoutEffect(() => {
    void fontTick;
    const measure = () => {
      if (prevContentKeyRef.current !== contentKey) {
        prevContentKeyRef.current = contentKey;
        requiredWidthRef.current.clear();
      }

      const hostEl = hostRef.current;
      const pillEl = pillRef.current;
      if (!hostEl || !pillEl) return;

      const measuredHostWidth = Math.floor(hostEl.getBoundingClientRect().width);
      const availWidth = measuredHostWidth > 0 ? measuredHostWidth : (containerWidth ?? 0);
      if (availWidth <= 0) return;

      const needed = measureSingleRowWidth(pillEl);
      if (needed <= 0) return;

      const wrapped = hasWrappedChildren(pillEl);
      const scrollOverflow = pillEl.scrollWidth > pillEl.clientWidth + 1;
      const overflowing = needed > availWidth || wrapped || scrollOverflow;

      requiredWidthRef.current.set(
        collapseLevel,
        overflowing ? Math.max(needed, availWidth + 1) : needed,
      );

      const levelFlags: CollapseFlags = {
        hasFlowName,
        hasTestButton,
        hasTidyUp,
        hasAssist,
        hasAuth,
        hasUndoRedo,
        hasStatusWord,
      };

      if (overflowing) {
        const next = nextApplicableLevel(collapseLevel, levelFlags);
        if (next !== null) setCollapseState({ key: contentKey, level: next });
        return;
      }

      if (collapseLevel > 0) {
        const prev = prevApplicableLevel(collapseLevel, levelFlags);
        const prevRequired = requiredWidthRef.current.get(prev);
        if (prevRequired !== undefined && availWidth >= prevRequired + HYSTERESIS_PX) {
          setCollapseState({ key: contentKey, level: prev });
        }
      }
    };
    measure();
  }, [
    containerWidth,
    collapseLevel,
    contentKey,
    fontTick,
    hasFlowName,
    hasTestButton,
    hasTidyUp,
    hasAssist,
    hasAuth,
    hasUndoRedo,
    hasStatusWord,
  ]);

  // Progressive collapse order (from least essential to most essential):
  // 1 flow name → 2 Test label → 3 spacing → 4 Tidy up → 5 Assist → 6 Auth
  // → 7 Undo/Redo → 8 status word (last). Defaults to level 0 in JSDOM.
  const showFlowName = collapseLevel < 1;
  const iconOnlyTest = collapseLevel >= 2;
  const compact = collapseLevel >= 3;
  const hideTidy = collapseLevel >= 4;
  const hideAssist = collapseLevel >= 5;
  const hideAuth = collapseLevel >= 6;
  const hideUndoRedo = collapseLevel >= 7;
  const shortStatusChip = collapseLevel >= 8;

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
    const showLabelText = Boolean(labelText) && !(shortStatusChip && versionText);
    return (
      <PillStatusChip
        tone={tone}
        pulse={chip === 'running'}
        compact={compact}
        title={fullTitle || undefined}
        className={compact ? 'max-w-[9rem]' : 'max-w-[14rem]'}
      >
        {versionText && (
          <span data-testid="pill-version-badge" className="shrink-0 font-mono">
            {versionText}
          </span>
        )}
        {versionText && showLabelText && (
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
        )}
        {chip === 'saved' && showLabelText && <Check size={12} className="shrink-0" />}
        {showLabelText && <span className="truncate">{labelText}</span>}
      </PillStatusChip>
    );
  })();

  const terminalRunChipNode: ReactNode =
    activeFlowRunId != null && (runStatus === 'cancelled' || runStatus === 'succeeded') ? (
      <PillStatusChip
        tone={runStatus === 'cancelled' ? 'muted' : 'green'}
        compact={compact}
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
            <PillStatusChip tone="amber" pulse={connectionStatus !== 'error'} compact={compact} data-testid="pill-stream-status-chip">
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
            compact={compact}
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
    <>
      <div ref={hostRef} className="flex w-full min-w-0 justify-center">
        <PillContainer ref={pillRef} compact={compact}>
          {flow?.name && showFlowName && (
            <>
              <span
                data-testid="canvas-flow-name"
                title={flow.name}
                className="inline-block max-w-[10rem] shrink-0 truncate px-1.5 text-sm font-medium text-fg"
              >
                {flow.name}
              </span>
          <span
            data-testid="pill-divider"
            aria-hidden="true"
            className="mx-1 inline-block h-6 w-px shrink-0 self-center bg-black/10 dark:bg-white/15"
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
      {!hideUndoRedo && !isReadOnly && canEdit && onUndo && onRedo && (
        <>
          <PillQuietButton
            iconOnly
            compact={compact}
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
            compact={compact}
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
      {!hideTidy && !isReadOnly && canEdit && onTidyUp && (
        <PillQuietButton
          iconOnly
          compact={compact}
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
      {!hideAssist && model.showAssist && <AssistToggleButton />}
      {!hideAuth && model.showAuth && (
        <PillQuietButton
          iconOnly
          compact={compact}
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
          compact={compact}
          aria-label={t('pill.more')}
          data-testid="pill-overflow-trigger"
        >
          <Ellipsis className="h-4 w-4" />
        </DropdownButton>
        <DropdownMenu anchor="bottom end">
          {hideUndoRedo && !isReadOnly && canEdit && onUndo && onRedo && (
            <>
              <DropdownItem data-testid="canvas-undo-button" disabled={!canUndo} onClick={onUndo}>
                {t('canvas.undo')}
              </DropdownItem>
              <DropdownItem data-testid="canvas-redo-button" disabled={!canRedo} onClick={onRedo}>
                {t('canvas.redo')}
              </DropdownItem>
            </>
          )}
          {hideTidy && !isReadOnly && canEdit && onTidyUp && (
            <DropdownItem data-testid="canvas-tidy-up-button" disabled={!canTidyUp} onClick={onTidyUp}>
              {t('canvas.tidyUp')}
            </DropdownItem>
          )}
          {hideAssist && model.showAssist && assistAvailable && (
            <DropdownItem
              data-testid="assist-toggle-overflow"
              onClick={() => (assistLayoutMode !== 'closed' ? closeAssist() : openAssist('panel'))}
            >
              {t('assist.toggle')}
            </DropdownItem>
          )}
          {hideAuth && model.showAuth && (
            <DropdownItem data-testid="auth-panel-toggle" onClick={onToggleAuth}>
              {t('pill.authToggle')}
            </DropdownItem>
          )}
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
          <PillDivider compact={compact} />
          <TestRunButton
            flow={{ flowId, isActive }}
            orgId={orgId}
            canExecute={canExecute}
            canEdit={canEdit}
            dirty={dirty}
            iconOnly={iconOnlyTest}
            onSave={onSave}
            onStarted={onRunStarted}
          />
        </>
      )}

      <PillDivider compact={compact} />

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
        </PillContainer>
      </div>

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
    </>
  );
}
