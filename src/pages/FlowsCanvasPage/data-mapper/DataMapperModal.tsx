import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/field-mapping.dto';
import type { SchemaConfigUpstreamDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';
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
  const sourcePaneRef = useRef<HTMLDivElement>(null);
  const targetPaneRef = useRef<HTMLDivElement>(null);
  const [recordIndex, setRecordIndex] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [swaggerOpen, setSwaggerOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [scope, setScope] = useState('$');
  const [editingDynamicId, setEditingDynamicId] = useState<string | null>(null);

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
      onSave({ ...cfg.draft, source: next });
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
  }, [cfg, wiredUpstream]);

  // Compute current record from source data. `sample` and `upstream` both
  // carry raw payloads in `data`; `swagger` and `manual` don't surface a
  // record (they're schema-only).
  const sampleData =
    cfg.draft.source.kind === 'sample' || cfg.draft.source.kind === 'upstream'
      ? cfg.draft.source.data
      : undefined;
  const recordCount = Array.isArray(sampleData) ? sampleData.length : 1;
  const currentRecord = Array.isArray(sampleData) ? sampleData[recordIndex] : sampleData;
  const computedOutput = useMemo(
    () => previewMapping(currentRecord, cfg.draft).output,
    [currentRecord, cfg.draft],
  );

  const editingMapping = useMemo(
    () => cfg.draft.mappings.find(m => m.id === editingMappingId) ?? null,
    [cfg.draft.mappings, editingMappingId],
  );

  const editingInitialValue = useMemo(() => {
    if (!editingMapping || !currentRecord) return undefined;
    return readPath(currentRecord, editingMapping.sourcePath);
  }, [editingMapping, currentRecord]);

  const handleChangeTransforms = useCallback(
    (mappingId: string, transforms: TransformStepDTO[]) => {
      cfg.updateMapping(mappingId, { transforms });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally depend on the stable inner callback, not the full cfg object literal which changes every render.
    [cfg.updateMapping],
  );

  // Wrapped to avoid MappingCanvas listener thrash on every parent render.
  // Depend on the stable inner callbacks (memoized with [] deps inside
  // useMapperConfig), NOT the full `cfg` object literal which is recreated
  // every render and would defeat the wrapper's purpose.
  const handleCreateMapping = useCallback(
    (sourcePath: string, targetPath: string) => {
      const m: FieldMappingDTO = {
        id: cryptoRandomId(),
        scope: '$',
        sourcePath,
        targetPath,
        transforms: [],
      };
      cfg.addMapping(m);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally depend on the stable inner callback, not the full cfg object literal which changes every render.
    [cfg.addMapping],
  );

  const handleRemoveMapping = useCallback(
    (id: string) => {
      cfg.removeMapping(id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally depend on the stable inner callback, not the full cfg object literal which changes every render.
    [cfg.removeMapping],
  );

  const handleAttemptClose = (next: boolean) => {
    if (!next && cfg.isDirty) {
      const ok = window.confirm(t('dataMapper.discardConfirm'));
      if (!ok) return;
    }
    onOpenChange(next);
  };

  const handleSave = () => {
    onSave(cfg.commit());
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleAttemptClose}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Dialog.Content className="fixed inset-6 bg-card-bg rounded-md shadow-2xl z-50 flex flex-col overflow-hidden">
          <Dialog.Description className="sr-only">
            {t('dataMapper.description')}
          </Dialog.Description>
          <header className="flex items-center justify-between px-4 py-2 bg-fg text-bg">
            <Dialog.Title className="text-sm font-medium">{resolvedTitle}</Dialog.Title>
            <div className="flex items-center gap-3">
              <ModeToggle mode={cfg.draft.mode} onChange={cfg.setMode} />
              <button
                type="button"
                onClick={() => handleAttemptClose(false)}
                className="text-xs px-3 py-1 bg-white/10 rounded"
              >
                {t('dataMapper.cancel')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={!cfg.isDirty}
                className="text-xs px-3 py-1 bg-indigo-500 disabled:opacity-50 rounded"
                data-testid="modal-save"
              >
                {cfg.isDirty ? t('dataMapper.save') : t('dataMapper.saved')}
              </button>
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
                  const id = crypto.randomUUID();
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
              />
            </div>
            {/* MappingCanvas requires position: relative on this wrapper for its absolute SVG. */}
            <div className="relative bg-card-bg">
              {cfg.draft.mode === 'ai' ? (
                <AiModeCenterPane
                  ai={cfg.draft.ai ?? DEFAULT_AI_CONFIG}
                  targetSchema={cfg.draft.target.inferred}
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function cryptoRandomId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'm_' + Math.random().toString(36).slice(2, 10);
}

function readPath(value: unknown, path: string): unknown {
  if (path === '$') return value;
  const segs = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: unknown = value;
  for (const s of segs) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[s];
  }
  return cur;
}
