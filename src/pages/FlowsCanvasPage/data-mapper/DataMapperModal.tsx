import { useRef, useState, useEffect, useMemo, useCallback, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogTitle, DialogDescription, DialogBody, CancelButton, SaveButton, DangerConfirmDialog } from '@/components/ui';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useBeforeUnloadGuard } from '@/hooks/useUnsavedChangesGuard';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { useMapperConfig } from './useMapperConfig';
import { isSameUpstream, useUpstreamSourceSync } from './useUpstreamSourceSync';
import { SourcePane } from './panes/SourcePane';
import { TargetPane } from './panes/TargetPane';
import { PreviewPane } from './panes/PreviewPane';
import { MappingCanvas } from './canvas/MappingCanvas';
import { UndrawnMappings } from './canvas/UndrawnMappings';
import { ModalToolbar } from './ModalToolbar';
import { PasteSampleDialog } from './schema/PasteSampleDialog';
import { SwaggerImportDialog } from './schema/SwaggerImportDialog';
import { withFieldFor } from './targetField';
import { jsScopeOf } from './transforms/jsScope';
import { TransformEditor } from './transforms/TransformEditor';
import { previewMapping } from './runtimePreview';
import { useRegexReplace } from './transforms/regexInWorker';
import { ModeToggle } from './modal/ModeToggle';
import { ScopeBreadcrumb } from './modal/ScopeBreadcrumb';
import { AiModeCenterPane } from './modal/AiModeCenterPane';
import { DynamicFieldEditor } from './dynamic/DynamicFieldEditor';
import { DEFAULT_AI_CONFIG } from './defaults';
import { useIsCanvasReadOnly } from '@/canvas/CanvasModeContext';
import { isEditableKeyboardTarget } from '../useCanvasHistory';
import { KeyboardMappingProvider } from './canvas/KeyboardMappingContext';
import { useKeyboardMapping } from './canvas/useKeyboardMapping';
// R3 finding #20: centralized utilities — no duplicate cryptoRandomId/readPathUi
import { cryptoRandomId, dynamicPath, fieldPath, fieldPaths, sourceFields, readPathUi } from './dmUtils';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: DataMapperConfigDTO;
  onSave: (next: DataMapperConfigDTO) => void;
  /** Persists background upstream schema snapshots without pushing canvas undo history. */
  onSilentSync?: (next: DataMapperConfigDTO) => void;
  title?: string;
  /**
   * The upstream vertex+output handle currently wired into this Data Mapper's
   * `source` input, if any. When provided AND the current source kind is not
   * already `upstream`, the Source pane shows a "Use upstream" button per
   * spec §4.4 — letting the user opt-in to upstream mode even when the
   * on-load auto-flip was skipped (because the user had pre-existing
   * authored mappings).
   */
  wiredUpstream?: { vertexId: string; outputName: string } | null;
  /** Human-readable name for the upstream vertex shown in the Source banner. */
  upstreamName?: string;
}

/**
 * Frame for the Data Mapper modal — wires the source/target panes, mapping
 * canvas, preview pane, toolbar, and paste-sample dialog together. Owns
 * draft state via `useMapperConfig`.
 *
 * `useMapperConfig` is single-mount: it reads `initial` once. To reseed
 * (e.g., open the modal on a different vertex), parents must remount via
 * `key={nodeId}` — this component does NOT add an internal reseed effect.
 *
 * Callers should conditionally render this component (`{open && <DataMapperModal ... />}`)
 * so closing the modal discards draft state. The `key={nodeId}` pattern handles the
 * reseed-on-different-vertex case if the modal is kept mounted across nodes.
 */
export function DataMapperModal(props: Props) {
  // F2: KeyboardMappingProvider wraps the content so DataMapperModalContent can
  // call useKeyboardMapping() below it. The content owns ALL modal state directly
  // — there is NO prop-drilling between the two. (A prior split threaded ~34 props
  // through a `ContentProps` interface whose hand-written setter signatures had
  // silently drifted from React's real Dispatch<SetStateAction<T>> types — e.g.
  // setPreviewOpen was typed function-only. Colocating the state in the content
  // removes that whole drift hazard class rather than re-typing a fragile
  // pass-through.)
  return (
    <KeyboardMappingProvider>
      <DataMapperModalContent {...props} />
    </KeyboardMappingProvider>
  );
}

function DataMapperModalContent({ open, onOpenChange, initial, onSave, onSilentSync, title, wiredUpstream, upstreamName }: Props) {
  const { t } = useTranslation('canvas');
  const kbd = useKeyboardMapping();
  const readOnly = useIsCanvasReadOnly();
  const resolvedTitle = title ?? t('dataMapper.title');
  const cfg = useMapperConfig(initial);
  // These three are memoized with [] deps inside useMapperConfig, so they are
  // referentially stable. Destructure them here and depend on the destructured
  // locals (not `cfg.addMapping` member access) so the MappingCanvas callback
  // wrappers below stay stable across renders WITHOUT an exhaustive-deps
  // suppression — the whole `cfg` object literal is recreated every render.
  const { addMapping, removeMapping, updateMapping, undo, redo } = cfg;
  const sourcePaneRef = useRef<HTMLDivElement>(null);
  const targetPaneRef = useRef<HTMLDivElement>(null);
  const [recordIndex, setRecordIndex] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [swaggerOpen, setSwaggerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [scope, setScope] = useState('$');
  const [editingDynamicId, setEditingDynamicId] = useState<string | null>(null);
  // R3 finding #14 (W9): replace window.confirm with shared DangerConfirmDialog
  const [discardOpen, setDiscardOpen] = useState(false);

  // beforeunload guard while open + dirty
  useBeforeUnloadGuard(open && cfg.isDirty, t('common:unsavedChanges.confirm'));

  // Auto-fetch upstream sample/schema when the source is bound to an upstream
  // vertex. Cached snapshots are written silently (no dirty) and propagated
  // back to the saved node via onSave so the canvas persists them on flow
  // save without forcing the user to click the modal's Save button.
  const upstreamSource: SchemaConfigUpstreamDTO | null =
    cfg.draft.source.kind === 'upstream' ? cfg.draft.source : null;
  // Note: depending on cfg.draft is intentional. The hook's onResolved is
  // captured via a ref inside useUpstreamSourceSync, so this callback's
  // identity changing per render does NOT refire the fetch effects — it
  // only ensures the closure reads the latest draft when invoked.
  const handleUpstreamResolved = useCallback(
    (next: SchemaConfigUpstreamDTO) => {
      // Chosen here and not saved yet: it stays an edit of the draft.
      if (!isSameUpstream(cfg.snapshot.source, next)) {
        cfg.fillSource(next);
        return;
      }
      cfg.syncSourceSilently(next);
      // R3 finding #13: persist only { source: next } merged onto the last-SAVED
      // snapshot, NOT the live draft. Using cfg.draft here would silently flush
      // any uncommitted in-modal edits (target schema changes, new mappings, etc.)
      // to disk as a side-effect of the background upstream schema fetch.
      // cfg.snapshot is the last committed value — the user's unsaved edits stay
      // local to cfg.draft and are not written until they click Save.
      (onSilentSync ?? onSave)({ ...cfg.snapshot, source: next });
    },
    [cfg, onSave, onSilentSync],
  );
  const upstream = useUpstreamSourceSync({
    open,
    source: upstreamSource,
    onResolved: handleUpstreamResolved,
  });
  // Destructure the stable refresh callback so the F1 effect below can depend on
  // it directly — `upstream` itself is a fresh object literal each render.
  const { refresh: refreshUpstream } = upstream;

  // Per spec §4.4: a "Use upstream" button surfaces in the Source pane when
  // an edge is wired into `source` AND the current source kind is not
  // already `upstream`. Lets the user opt-in even when the on-load auto-flip
  // was skipped because of pre-existing authored mappings.
  //
  // F1: flipping the source to `upstream` must ALSO fetch the latest output —
  // useUpstreamSourceSync only auto-fetches on an open false→true transition or
  // a runStatus flip to 'succeeded', neither of which fires when the source
  // changes while the modal is already open. We can't call upstream.refresh()
  // inline here: the hook reads its bound source from a ref it updates in a
  // layout effect, so at this point the ref still holds the pre-reset (null)
  // source and fetchNow would early-return. Instead flag a pending refresh and
  // fire it from the effect below once the draft source has actually committed
  // to `upstream` (by then the hook's ref is up to date). The hook's own
  // open-transition guard prevents any double-fetch.
  const pendingUpstreamRefreshRef = useRef(false);
  const handleResetToUpstream = useCallback(() => {
    if (!wiredUpstream) return;
    cfg.setSource({
      kind: 'upstream',
      vertexId: wiredUpstream.vertexId,
      outputName: wiredUpstream.outputName,
      inferred: { kind: 'object', optional: false, fields: {} },
      data: null,
      capturedFromRunId: null,
      capturedAt: null,
    });
    pendingUpstreamRefreshRef.current = true;
  }, [cfg, wiredUpstream]);

  useEffect(() => {
    if (pendingUpstreamRefreshRef.current && cfg.draft.source.kind === 'upstream') {
      pendingUpstreamRefreshRef.current = false;
      void refreshUpstream();
    }
  }, [cfg.draft.source, refreshUpstream]);

  // Compute current record from source data. `sample` and `upstream` both
  // carry raw payloads in `data`; `swagger` and `manual` don't surface a
  // record (they're schema-only).
  const sampleData =
    cfg.draft.source.kind === 'sample' || cfg.draft.source.kind === 'upstream'
      ? cfg.draft.source.data
      : undefined;
  const recordCount = Array.isArray(sampleData) ? sampleData.length : 1;
  const currentRecord = Array.isArray(sampleData) ? sampleData[recordIndex] : sampleData;
  // R3 finding #7: narrow memo deps to just the values previewMapping reads —
  // `mappings`, `outputMode`, `dynamicFields` and `currentRecord`. Depending on the whole
  // `cfg.draft` means the memo re-runs on every keystroke in any field (e.g.
  // target schema edits, source changes) even when mappings haven't changed.
  const { mappings, outputMode, dynamicFields } = cfg.draft;
  const regexReplace = useRegexReplace();
  const computedOutput = useMemo(
    // Pass only the fields previewMapping actually reads (enforced by its Pick
    // parameter type) so exhaustive-deps is satisfied without any suppression.
    () => previewMapping(currentRecord, { mappings, outputMode, dynamicFields }, regexReplace).output,
    [currentRecord, mappings, outputMode, dynamicFields, regexReplace],
  );

  const editingMapping = useMemo(
    () => cfg.draft.mappings.find(m => m.id === editingMappingId) ?? null,
    [cfg.draft.mappings, editingMappingId],
  );

  const editingInitialValue = useMemo(() => {
    if (!editingMapping || !currentRecord) return undefined;
    return readPathUi(currentRecord, editingMapping.sourcePath);
  }, [editingMapping, currentRecord]);

  const editingScope = useMemo(
    () => jsScopeOf(cfg.draft.source.inferred, dynamicFields, editingMapping?.sourcePath),
    [cfg.draft.source.inferred, dynamicFields, editingMapping?.sourcePath],
  );

  const handleChangeTransforms = useCallback(
    (mappingId: string, transforms: TransformStepDTO[]) => {
      updateMapping(mappingId, { transforms });
    },
    [updateMapping],
  );

  // Wrapped to avoid MappingCanvas listener thrash on every parent render.
  // `addMapping`/`removeMapping` are the stable destructured callbacks above.
  const handleCreateMapping = useCallback(
    (sourcePath: string, targetPath: string) => {
      const m: FieldMappingDTO = {
        id: cryptoRandomId(),
        scope: '$',
        sourcePath,
        targetPath,
        transforms: [],
      };
      addMapping(m);
    },
    [addMapping],
  );

  /** A source field that was dropped beside the target fields gets one of its own. */
  const handleCreateField = (sourcePath: string) => {
    const { source, target } = cfg.draft;
    if (target.inferred.kind !== 'object') return;
    const added = withFieldFor(sourcePath, source.inferred, dynamicFields, target.inferred);
    if (!added) return;
    cfg.setTargetAndAddMapping(
      { kind: 'manual', inferred: added.target },
      {
        id: cryptoRandomId(),
        scope: '$',
        sourcePath,
        targetPath: fieldPath(added.name),
        transforms: [],
      },
    );
  };

  const mappingByTargetPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of cfg.draft.mappings) {
      if (m.scope === '$') map.set(m.targetPath, m.id);
    }
    return map;
  }, [cfg.draft.mappings]);

  useEffect(() => {
    if (!open || readOnly) return;
    const hasNestedDialog = pasteOpen || swaggerOpen || editingMapping !== null || editingDynamicId !== null || discardOpen;
    if (hasNestedDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableKeyboardTarget(e.target)) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        redo();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, readOnly, pasteOpen, swaggerOpen, editingMapping, editingDynamicId, discardOpen, undo, redo]);

  const handleRemoveMapping = useCallback(
    (id: string) => {
      removeMapping(id);
    },
    [removeMapping],
  );

  // R3 finding #19: keyboard pip activation — source picks up, target maps, __cancel__ cancels.
  const handleSourcePipKeyboard = useCallback((path: string) => {
    if (path === '__cancel__') { kbd.cancel(); return; }
    kbd.pickUp(path);
  }, [kbd]);

  const handleTargetPipKeyboard = useCallback((path: string) => {
    if (path === '__cancel__') { kbd.cancel(); return; }
    kbd.mapTo(path, handleCreateMapping);
  }, [kbd, handleCreateMapping]);

  const handleAttemptClose = (next: boolean) => {
    if (!next && cfg.isDirty) {
      // R3 finding #14 (W9): never window.confirm — use shared DangerConfirmDialog
      setDiscardOpen(true);
      return;
    }
    onOpenChange(next);
  };

  const handleSave = (e: MouseEvent<HTMLElement>) => {
    if (!canBeSaved([e.currentTarget.closest('[role=dialog]')!])) return; // the field says why
    onSave(cfg.commit());
    onOpenChange(false);
  };

  return (
    <>
    <DangerConfirmDialog
      open={discardOpen}
      onClose={() => setDiscardOpen(false)}
      onConfirm={() => { setDiscardOpen(false); onOpenChange(false); }}
      title={t('dataMapper.discardConfirm.title')}
      description={t('dataMapper.discardConfirm.body')}
      confirmLabel={t('dataMapper.discardConfirm.confirm')}
      cancelLabel={t('dataMapper.discardConfirm.cancel')}
    />
    <Dialog
      open={open}
      onClose={handleAttemptClose}
      className="!max-w-none !w-auto !rounded-none !p-0 inset-6 fixed"
    >
      <DialogDescription className="sr-only">
        {t('dataMapper.description')}
      </DialogDescription>
      <DialogBody className="!mt-0 !p-0 flex flex-col h-full overflow-hidden">
        {/* Inside the dialog: what is outside of it is hidden from screen readers while it is open. */}
        <div role="status" aria-live="polite" aria-atomic className="sr-only">
          {kbd.announcement}
        </div>
        <header className="flex items-center justify-between px-4 py-2 bg-card-bg border-b border-border">
          <DialogTitle className="text-sm font-medium">{resolvedTitle}</DialogTitle>
          <div className="flex items-center gap-3">
            <ModeToggle mode={cfg.draft.mode} onChange={cfg.setMode} />
            <CancelButton
              type="button"
              onClick={() => handleAttemptClose(false)}
              className="text-xs"
            >
              {t('dataMapper.cancel')}
            </CancelButton>
            <SaveButton
              type="button"
              onClick={handleSave}
              disabled={!cfg.isDirty || readOnly}
              data-testid="modal-save"
            >
              {cfg.isDirty ? t('dataMapper.save') : t('dataMapper.saved')}
            </SaveButton>
          </div>
        </header>

        <ModalToolbar
          recordCount={recordCount}
          recordIndex={recordIndex}
          onRecordIndexChange={setRecordIndex}
          previewOpen={previewOpen}
          onTogglePreview={() => setPreviewOpen((o) => !o)}
          canUndo={cfg.canUndo}
          canRedo={cfg.canRedo}
          onUndo={undo}
          onRedo={redo}
          readOnly={readOnly}
        />

        <ScopeBreadcrumb scope={scope} onNavigate={setScope} />

        <div className="min-h-0 flex-1 grid grid-rows-[minmax(0,1fr)] grid-cols-[1fr_0.8fr_1.2fr] overflow-hidden bg-muted">
          <div ref={sourcePaneRef} className="border-r border-border overflow-hidden flex flex-col">
            <SourcePane
              source={cfg.draft.source}
              recordIndex={recordIndex}
              onOpenPasteSample={() => setPasteOpen(true)}
              onOpenSwagger={() => setSwaggerOpen(true)}
              onRefreshUpstream={cfg.draft.source.kind === 'upstream' ? upstream.refresh : undefined}
              isUpstreamTooLarge={upstream.isTooLarge}
              onResetToUpstream={wiredUpstream ? handleResetToUpstream : undefined}
              upstreamName={upstreamName}
              scope={scope}
              dynamicFields={cfg.draft.dynamicFields}
              onDynamicFieldClick={(id) => setEditingDynamicId(id)}
              onAddDynamicField={() => {
                // F3: use the cryptoRandomId helper (Math.random fallback) so
                // adding a field never throws in a context lacking crypto.randomUUID.
                const id = cryptoRandomId();
                const names = new Set(cfg.draft.dynamicFields.map((f) => f.name));
                let n = names.size + 1;
                while (names.has(`field_${n}`)) n++;
                cfg.addDynamicField({
                  id,
                  name: `field_${n}`,
                  scope,
                  outputType: 'string',
                  kind: 'template',
                  template: { tokens: [] },
                });
                setEditingDynamicId(id);
              }}
              onPipKeyboardActivate={handleSourcePipKeyboard}
              keyboardPickedPath={kbd.pickedSourcePath}
            />
          </div>
          {/* MappingCanvas requires position: relative on this wrapper for its absolute SVG. */}
          <div className="relative bg-card-bg">
            {cfg.draft.mode === 'ai' ? (
              <AiModeCenterPane
                ai={cfg.draft.ai ?? DEFAULT_AI_CONFIG}
                onChange={cfg.setAiConfig}
              />
            ) : (
              <>
                <MappingCanvas
                  sourcePaneRef={sourcePaneRef}
                  targetPaneRef={targetPaneRef}
                  mappings={cfg.draft.mappings}
                  onCreateMapping={handleCreateMapping}
                  onCreateField={handleCreateField}
                  onRemoveMapping={handleRemoveMapping}
                  onOpenTransformEditor={setEditingMappingId}
                />
                <UndrawnMappings
                  mappings={cfg.draft.mappings}
                  sourcePaths={new Set([...sourceFields(cfg.draft.source.inferred).map((f) => f.path), ...dynamicFields.map((f) => dynamicPath(f.name))])}
                  targetPaths={new Set(fieldPaths(cfg.draft.target.inferred))}
                  onRemove={handleRemoveMapping}
                />
              </>
            )}
          </div>
          <div ref={targetPaneRef} className="border-l border-border overflow-hidden flex flex-col data-dropping:outline-2 data-dropping:-outline-offset-2 data-dropping:outline-indigo-400">
            <TargetPane
              target={cfg.draft.target}
              computedOutput={computedOutput}
              onSchemaChange={(next: SchemaTreeDTO, moved) => cfg.setTarget({ kind: 'manual', inferred: next }, moved)}
              onPipKeyboardActivate={handleTargetPipKeyboard}
              hasPickedSource={kbd.pickedSourcePath !== null}
              onAddForPicked={() => kbd.mapTo('', handleCreateField)}
              mappingByTargetPath={mappingByTargetPath}
              onRemoveMapping={handleRemoveMapping}
            />
          </div>
        </div>

        {previewOpen && (
          <PreviewPane
            inputRecord={currentRecord}
            outputRecord={computedOutput}
            recordIndex={recordIndex}
          />
        )}

        {editingDynamicId && (() => {
          const field = cfg.draft.dynamicFields.find((f) => f.id === editingDynamicId);
          if (!field) return null;
          return (
            <DynamicFieldEditor
              field={field}
              sourceSchema={cfg.draft.source.inferred}
              jsScope={jsScopeOf(cfg.draft.source.inferred, cfg.draft.dynamicFields.filter((f) => f.id !== field.id))}
              otherNames={cfg.draft.dynamicFields.filter((f) => f.id !== field.id).map((f) => f.name)}
              onChange={(id, patch) => cfg.updateDynamicField(id, patch)}
              onRemove={() => { cfg.removeDynamicField(field.id); setEditingDynamicId(null); }}
              onClose={() => setEditingDynamicId(null)}
            />
          );
        })()}

        <PasteSampleDialog
          open={pasteOpen}
          onOpenChange={setPasteOpen}
          onAccept={cfg.setSource}
        />

        <SwaggerImportDialog
          open={swaggerOpen}
          onOpenChange={setSwaggerOpen}
          onAccept={cfg.setSource}
        />

        <TransformEditor
          open={editingMapping !== null}
          onClose={() => setEditingMappingId(null)}
          mapping={editingMapping}
          initialValue={editingInitialValue}
          recordSource={currentRecord}
          jsScope={editingScope}
          onChangeTransforms={handleChangeTransforms}
        />
      </DialogBody>
    </Dialog>
    </>
  );
}

// cryptoRandomId and readPathUi (formerly readPath) are now in ./dmUtils — imported above.
