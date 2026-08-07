import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogTitle, DialogDescription, DialogBody, CancelButton, SaveButton, DangerConfirmDialog } from '@/components/ui';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { useMapperConfig } from './useMapperConfig';
import { useUpstreamSourceSync } from './useUpstreamSourceSync';
import { SourcePane } from './panes/SourcePane';
import { TargetPane } from './panes/TargetPane';
import { PreviewPane } from './panes/PreviewPane';
import { MappingCanvas } from './canvas/MappingCanvas';
import { ModalToolbar } from './ModalToolbar';
import { PasteSampleDialog } from './schema/PasteSampleDialog';
import { SwaggerImportDialog } from './schema/SwaggerImportDialog';
import { TransformEditor } from './transforms/TransformEditor';
import { previewMapping } from './runtimePreview';
import { ModeToggle } from './modal/ModeToggle';
import { ScopeBreadcrumb } from './modal/ScopeBreadcrumb';
import { AiModeCenterPane } from './modal/AiModeCenterPane';
import { DynamicFieldEditor } from './dynamic/DynamicFieldEditor';
import { DEFAULT_AI_CONFIG } from './defaults';
import { KeyboardMappingProvider } from './canvas/KeyboardMappingContext';
import { useKeyboardMapping } from './canvas/useKeyboardMapping';
// R3 finding #20: centralized utilities — no duplicate cryptoRandomId/readPathUi
import { cryptoRandomId, readPathUi } from './dmUtils';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: DataMapperConfigDTO;
  onSave: (next: DataMapperConfigDTO) => void;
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
export function DataMapperModal({ open, onOpenChange, initial, onSave, title, wiredUpstream }: Props) {
  const { t } = useTranslation('canvas');
  const resolvedTitle = title ?? t('dataMapper.title');
  const cfg = useMapperConfig(initial);
  // These three are memoized with [] deps inside useMapperConfig, so they are
  // referentially stable. Destructure them here and depend on the destructured
  // locals (not `cfg.addMapping` member access) so the MappingCanvas callback
  // wrappers below stay stable across renders WITHOUT an exhaustive-deps
  // suppression — the whole `cfg` object literal is recreated every render.
  const { addMapping, removeMapping, updateMapping } = cfg;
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
  useEffect(() => {
    if (!open || !cfg.isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [open, cfg.isDirty]);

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
      cfg.syncSourceSilently(next);
      // R3 finding #13: persist only { source: next } merged onto the last-SAVED
      // snapshot, NOT the live draft. Using cfg.draft here would silently flush
      // any uncommitted in-modal edits (target schema changes, new mappings, etc.)
      // to disk as a side-effect of the background upstream schema fetch.
      // cfg.snapshot is the last committed value — the user's unsaved edits stay
      // local to cfg.draft and are not written until they click Save.
      onSave({ ...cfg.snapshot, source: next });
    },
    [cfg, onSave],
  );
  const upstream = useUpstreamSourceSync({
    open,
    source: upstreamSource,
    onResolved: handleUpstreamResolved,
  });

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
      void upstream.refresh();
    }
  }, [cfg.draft.source, upstream.refresh]);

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
  // `mappings`, `outputMode`, and `currentRecord`. Depending on the whole
  // `cfg.draft` means the memo re-runs on every keystroke in any field (e.g.
  // target schema edits, source changes) even when mappings haven't changed.
  const { mappings, outputMode } = cfg.draft;
  const computedOutput = useMemo(
    // Pass only the fields previewMapping actually reads (enforced by its Pick
    // parameter type) so exhaustive-deps is satisfied without any suppression.
    () => previewMapping(currentRecord, { mappings, outputMode }).output,
    [currentRecord, mappings, outputMode],
  );

  const editingMapping = useMemo(
    () => cfg.draft.mappings.find(m => m.id === editingMappingId) ?? null,
    [cfg.draft.mappings, editingMappingId],
  );

  const editingInitialValue = useMemo(() => {
    if (!editingMapping || !currentRecord) return undefined;
    return readPathUi(currentRecord, editingMapping.sourcePath);
  }, [editingMapping, currentRecord]);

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

  const handleRemoveMapping = useCallback(
    (id: string) => {
      removeMapping(id);
    },
    [removeMapping],
  );

  const handleAttemptClose = (next: boolean) => {
    if (!next && cfg.isDirty) {
      // R3 finding #14 (W9): never window.confirm — use shared DangerConfirmDialog
      setDiscardOpen(true);
      return;
    }
    onOpenChange(next);
  };

  const handleSave = () => {
    onSave(cfg.commit());
    onOpenChange(false);
  };

  return (
    <KeyboardMappingProvider>
    <DataMapperModalContent
      open={open}
      cfg={cfg}
      upstream={upstream}
      resolvedTitle={resolvedTitle}
      wiredUpstream={wiredUpstream}
      handleResetToUpstream={handleResetToUpstream}
      handleAttemptClose={handleAttemptClose}
      handleSave={handleSave}
      handleCreateMapping={handleCreateMapping}
      handleRemoveMapping={handleRemoveMapping}
      handleChangeTransforms={handleChangeTransforms}
      discardOpen={discardOpen}
      setDiscardOpen={setDiscardOpen}
      onOpenChange={onOpenChange}
      recordCount={recordCount}
      recordIndex={recordIndex}
      setRecordIndex={setRecordIndex}
      previewOpen={previewOpen}
      setPreviewOpen={setPreviewOpen}
      scope={scope}
      setScope={setScope}
      currentRecord={currentRecord}
      computedOutput={computedOutput}
      setEditingMappingId={setEditingMappingId}
      editingMapping={editingMapping}
      editingInitialValue={editingInitialValue}
      editingDynamicId={editingDynamicId}
      setEditingDynamicId={setEditingDynamicId}
      pasteOpen={pasteOpen}
      setPasteOpen={setPasteOpen}
      swaggerOpen={swaggerOpen}
      setSwaggerOpen={setSwaggerOpen}
      sourcePaneRef={sourcePaneRef}
      targetPaneRef={targetPaneRef}
    />
    </KeyboardMappingProvider>
  );
}

// Props passed down to the inner content component that uses keyboard mapping context.
// This lets us call useKeyboardMapping() inside without lifting the provider above the Dialog.
interface ContentProps {
  open: boolean;
  cfg: ReturnType<typeof useMapperConfig>;
  upstream: { refresh: () => Promise<void> };
  resolvedTitle: string;
  wiredUpstream?: { vertexId: string; outputName: string } | null;
  handleResetToUpstream: () => void;
  handleAttemptClose: (next: boolean) => void;
  handleSave: () => void;
  handleCreateMapping: (sourcePath: string, targetPath: string) => void;
  handleRemoveMapping: (id: string) => void;
  handleChangeTransforms: (mappingId: string, transforms: TransformStepDTO[]) => void;
  discardOpen: boolean;
  setDiscardOpen: (v: boolean) => void;
  onOpenChange: (v: boolean) => void;
  recordCount: number;
  recordIndex: number;
  setRecordIndex: (v: number) => void;
  previewOpen: boolean;
  setPreviewOpen: (fn: (prev: boolean) => boolean) => void;
  scope: string;
  setScope: (v: string) => void;
  currentRecord: unknown;
  computedOutput: unknown;
  setEditingMappingId: (v: string | null) => void;
  editingMapping: FieldMappingDTO | null;
  editingInitialValue: unknown;
  editingDynamicId: string | null;
  setEditingDynamicId: (v: string | null) => void;
  pasteOpen: boolean;
  setPasteOpen: (v: boolean) => void;
  swaggerOpen: boolean;
  setSwaggerOpen: (v: boolean) => void;
  sourcePaneRef: React.RefObject<HTMLDivElement | null>;
  targetPaneRef: React.RefObject<HTMLDivElement | null>;
}

function DataMapperModalContent({
  open, cfg, upstream, resolvedTitle, wiredUpstream,
  handleResetToUpstream, handleAttemptClose, handleSave,
  handleCreateMapping, handleRemoveMapping, handleChangeTransforms,
  discardOpen, setDiscardOpen, onOpenChange,
  recordCount, recordIndex, setRecordIndex,
  previewOpen, setPreviewOpen,
  scope, setScope,
  currentRecord, computedOutput,
  setEditingMappingId, editingMapping, editingInitialValue,
  editingDynamicId, setEditingDynamicId,
  pasteOpen, setPasteOpen, swaggerOpen, setSwaggerOpen,
  sourcePaneRef, targetPaneRef,
}: ContentProps) {
  const { t } = useTranslation('canvas');
  const kbd = useKeyboardMapping();

  // R3 finding #19: keyboard pip activation — source picks up, target maps, __cancel__ cancels
  const handleSourcePipKeyboard = useCallback((path: string) => {
    if (path === '__cancel__') { kbd.cancel(); return; }
    kbd.pickUp(path);
  }, [kbd]);

  const handleTargetPipKeyboard = useCallback((path: string) => {
    if (path === '__cancel__') { kbd.cancel(); return; }
    kbd.mapTo(path, handleCreateMapping);
  }, [kbd, handleCreateMapping]);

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
      <DialogBody className="!p-0 flex flex-col h-full overflow-hidden">
        <header className="flex items-center justify-between px-4 py-2 bg-fg text-bg">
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
              disabled={!cfg.isDirty}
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
        />

        <ScopeBreadcrumb scope={scope} onNavigate={setScope} />

        <div className="flex-1 grid grid-cols-[1.1fr_1fr_1.1fr] overflow-hidden bg-muted">
          <div ref={sourcePaneRef} className="border-r border-border overflow-hidden flex flex-col">
            <SourcePane
              source={cfg.draft.source}
              recordIndex={recordIndex}
              onOpenPasteSample={() => setPasteOpen(true)}
              onOpenSwagger={() => setSwaggerOpen(true)}
              onRefreshUpstream={cfg.draft.source.kind === 'upstream' ? upstream.refresh : undefined}
              onResetToUpstream={wiredUpstream ? handleResetToUpstream : undefined}
              scope={scope}
              dynamicFields={cfg.draft.dynamicFields}
              onDynamicFieldClick={(id) => setEditingDynamicId(id)}
              onAddDynamicField={() => {
                // F3: use the cryptoRandomId helper (Math.random fallback) so
                // adding a field never throws in a context lacking crypto.randomUUID.
                const id = cryptoRandomId();
                cfg.addDynamicField({
                  id,
                  name: `field_${cfg.draft.dynamicFields.length + 1}`,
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
              <MappingCanvas
                sourcePaneRef={sourcePaneRef}
                targetPaneRef={targetPaneRef}
                mappings={cfg.draft.mappings}
                onCreateMapping={handleCreateMapping}
                onRemoveMapping={handleRemoveMapping}
                onOpenTransformEditor={setEditingMappingId}
              />
            )}
          </div>
          <div ref={targetPaneRef} className="border-l border-border overflow-hidden flex flex-col">
            <TargetPane
              target={cfg.draft.target}
              computedOutput={computedOutput}
              onSchemaChange={(next: SchemaTreeDTO) => cfg.setTarget({ kind: 'manual', inferred: next })}
              onPipKeyboardActivate={handleTargetPipKeyboard}
              hasPickedSource={kbd.pickedSourcePath !== null}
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
              onChange={(id, patch) => cfg.updateDynamicField(id, patch)}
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
          onChangeTransforms={handleChangeTransforms}
        />
      </DialogBody>
    </Dialog>
    </>
  );
}

// cryptoRandomId and readPathUi (formerly readPath) are now in ./dmUtils — imported above.
