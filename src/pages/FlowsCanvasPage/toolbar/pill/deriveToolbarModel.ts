/**
 * Pure visibility/emphasis logic for the adaptive pill toolbar.
 * Spec matrix: meta/docs/superpowers/specs/2026-07-10-canvas-toolbar-adaptive-pill-design.md
 *
 * Draft-ahead semantics intentionally mirror PublishButton.computePublishState:
 * dirty → unsaved; draftVersionId !== publishedVersionId → draft ahead; else published.
 */

export type PillLifecycle = 'editing' | 'savedAhead' | 'publishedClean' | 'running' | 'readOnly';
export type PillCta = 'save' | 'publish' | 'run' | 'stop' | null;
export type PillChip = 'unsaved' | 'saved' | 'draft' | 'draftAhead' | 'published' | 'running' | 'viewOnly' | null;
export type PillTestButton = 'saveAndTest' | 'runTest' | null;
export type PillOverflowItem = 'dependencies' | 'createTemplate' | 'runPublished' | 'proServices';

export interface ToolbarFlags {
  hasFlow: boolean;
  dirty: boolean;
  saving: boolean;
  justSaved: boolean;
  draftVersionId: string | null;
  publishedVersionId: string | null;
  running: boolean;
  isReadOnly: boolean;
  canEdit: boolean;
  canPublish: boolean;
  canExecute: boolean;
  canForceUnlock: boolean;
  canCreatePlatformTemplate: boolean;
  canSubmitProServiceQuote: boolean;
  /** True when the canvas has connector-instance targets to authenticate. */
  authSectionsPresent: boolean;
}

export interface ToolbarModel {
  lifecycle: PillLifecycle;
  showLock: boolean;
  showSettings: boolean;
  showTodos: boolean;
  showAssist: boolean;
  showAuth: boolean;
  overflow: PillOverflowItem[];
  testButton: PillTestButton;
  chip: PillChip;
  cta: PillCta;
  updatesAllowed: boolean;
  showQuietRun: boolean;
}

export function deriveToolbarModel(f: ToolbarFlags): ToolbarModel {
  const lifecycle: PillLifecycle = f.running
    ? 'running'
    : f.isReadOnly
      ? 'readOnly'
      : f.dirty || f.saving
        ? 'editing'
        : f.draftVersionId !== f.publishedVersionId
          ? 'savedAhead'
          : 'publishedClean';

  const hasPublished = f.publishedVersionId !== null;
  const actionable = lifecycle !== 'running' && lifecycle !== 'readOnly';

  let chip: PillChip;
  let cta: PillCta;
  switch (lifecycle) {
    case 'editing':
      chip = 'unsaved';
      cta = 'save';
      break;
    case 'savedAhead':
      chip = f.justSaved ? 'saved' : hasPublished ? 'draftAhead' : 'draft';
      cta = f.canPublish ? 'publish' : null;
      break;
    case 'publishedClean':
      // Corner: nothing drafted or published yet (both null) — say nothing rather than lie.
      chip = f.justSaved ? 'saved' : hasPublished ? 'published' : null;
      cta = hasPublished && f.canExecute ? 'run' : null;
      break;
    case 'running':
      chip = 'running';
      // WEB-SEC-009: 'stop' was the only CTA not gated on FLOW_EXECUTE — every
      // other lifecycle's action checks a permission (publish/run/testButton
      // all gate on canPublish/canExecute). A viewer without FLOW_EXECUTE could
      // see and click Stop on someone else's in-flight run (server 403s, but
      // the affordance shouldn't be offered). The Running chip stays visible —
      // only the destructive action is withheld.
      cta = f.canExecute ? 'stop' : null;
      break;
    case 'readOnly':
      chip = 'viewOnly';
      cta = null;
      break;
  }

  const overflow: PillOverflowItem[] = ['dependencies'];
  if (f.canSubmitProServiceQuote && lifecycle !== 'readOnly') overflow.push('proServices');
  if (f.canCreatePlatformTemplate) overflow.push('createTemplate');
  if (lifecycle === 'savedAhead' && hasPublished && f.canExecute) overflow.push('runPublished');

  return {
    lifecycle,
    showLock: f.hasFlow && (f.canEdit || f.canForceUnlock),
    showSettings: f.hasFlow,
    showTodos: f.hasFlow,
    showAssist: lifecycle !== 'readOnly',
    showAuth: f.authSectionsPresent && lifecycle !== 'readOnly',
    overflow,
    testButton:
      actionable && f.hasFlow && f.canExecute && f.canEdit
        ? f.dirty || f.saving
          ? 'saveAndTest'
          : 'runTest'
        : null,
    chip,
    cta,
    updatesAllowed: actionable && f.canEdit,
    showQuietRun: lifecycle === 'readOnly' && hasPublished && f.canExecute,
  };
}
