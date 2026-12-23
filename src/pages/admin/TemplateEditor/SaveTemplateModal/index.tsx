import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowNode, FlowEdge } from '@kineticflux/shared-dto/runs/flow.entity';
import type { BlankedFieldDTO } from '@kineticflux/shared-dto/templates/template.entity';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Input,
  Textarea,
  Field,
  Label,
} from '@/components/ui';
import { ExpandedStripPanel } from '@/modals/shared/ExpandedStripPanel';
import { tellLeftOut } from '@/modals/shared/tellLeftOut';
import { isAlwaysBlanked, scanFields } from '@/modals/shared/scanFields';
import { ManifestsGate } from '@/modals/shared/ManifestsGate';
import { useComponentManifests, useManifests } from '@/hooks/useComponentManifests';
import { useUpdateTemplateMutation } from '../api/useUpdateTemplateMutation';
import type { EditedTemplate } from '../api/useTemplateDetailQuery';
import { ConcurrencyConflictBanner } from './ConcurrencyConflictBanner';
import { ZodValidationBanner } from './ZodValidationBanner';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Metadata {
  name: string;
  description: string | null;
  icon: string | null;
  gradient: string | null;
  /** Not edited here. svc replaces the whole template, so they have to be sent along. */
  aiSummary: string | null;
  aiUsageNotes: string | null;
  categoryIds: string[];
}

export interface SaveTemplateModalProps {
  open: boolean;
  onClose: () => void;
  templateId: string;
  currentMetadata: Metadata;
  /** Raw xyflow graph state — nodes / edges. */
  currentGraph: { nodes: { id: string; data?: unknown }[]; edges: unknown[] };
  /** The optimistic lock version currently held by the editor. */
  lockVersion: number;
  /** Called with the template as svc has stored it. */
  onSaved: (saved: EditedTemplate) => void;
  /** Optional: called when the user clicks "Jump to node" in the 422 banner. */
  onJumpToNode?: (nodeId: string) => void;
}

interface ConflictState {
  currentLockVersion: number;
  yourLockVersion: number;
  lastUpdatedByUserId: string | null;
}

interface ZodErrState {
  nodeId: string;
  fieldName: string | null;
  zodIssues: Array<{ path: string[]; message: string; code: string }>;
}

function isConflictShape(d: unknown): d is ConflictState {
  if (d === null || typeof d !== 'object') return false;
  return 'currentLockVersion' in d && 'yourLockVersion' in d;
}

function isZodErrShape(d: unknown): d is ZodErrState {
  if (d === null || typeof d !== 'object') return false;
  return 'nodeId' in d && 'zodIssues' in d;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SaveTemplateModal(props: SaveTemplateModalProps) {
  const { t } = useTranslation('admin');
  const [meta, setMeta] = useState<Metadata>(props.currentMetadata);
  const [blankedSet, setBlankedSet] = useState<Set<string>>(new Set());
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [zodErr, setZodErr] = useState<ZodErrState | null>(null);
  const [genericError, setGenericError] = useState<string | null>(null);

  // PATTERN-RENDERSYNC: sync meta when the modal re-opens with different props
  // (e.g. after a save-then-reopen). Sentinel starts undefined so the first
  // mount-with-data sync is never skipped on react-query cache-hits.
  const [syncedMetadata, setSyncedMetadata] = useState<Metadata | undefined>(undefined);
  if (props.open && props.currentMetadata !== syncedMetadata) {
    setSyncedMetadata(props.currentMetadata);
    setMeta(props.currentMetadata);
  }

  // index-1-3: the modal stays mounted across close/reopen (it only returns null
  // when !open), so error banners and secret-blanking selections from a prior
  // failed attempt would otherwise persist into the next open. Reset them on the
  // closed→open transition. Render-phase sentinel (consistent with
  // PATTERN-RENDERSYNC above) rather than an effect, which would trip
  // react-hooks/set-state-in-effect and lag a frame behind the open.
  const [openSentinel, setOpenSentinel] = useState(props.open);
  if (props.open !== openSentinel) {
    setOpenSentinel(props.open);
    if (props.open) {
      setConflict(null);
      setZodErr(null);
      setGenericError(null);
      setBlankedSet(new Set());
    }
  }

  const mutation = useUpdateTemplateMutation(props.templateId);

  // The scan for secret fields (scanFields) goes by the manifests: with an empty map, a
  // bound secret would be shown and not be blanked. `null` as in the editor. svc blanks
  // them again, so this helps the user and is not the boundary.
  const manifestById = useManifests(null);
  const manifestsLoaded = useComponentManifests(null).data !== undefined;
  const rows = scanFields(props.currentGraph, manifestById);

  const onSubmit = () => {
    setConflict(null);
    setZodErr(null);
    setGenericError(null);

    // Build the blankedFields list — always include what svc strips.
    const blankedKeysSeen = new Set<string>(blankedSet);
    for (const r of rows) {
      if (isAlwaysBlanked(r)) {
        blankedKeysSeen.add(`${r.nodeId}::${r.fieldName}`);
      }
    }
    const blankedFields = Array.from(blankedKeysSeen).map((k) => {
      const [nodeId, fieldName] = k.split('::');
      return { nodeId, fieldName };
    });

    mutation.mutate(
      {
        name: meta.name.trim(),
        description: meta.description?.trim() || undefined,
        icon: meta.icon ?? undefined,
        gradient: meta.gradient ?? undefined,
        aiSummary: meta.aiSummary ?? undefined,
        aiUsageNotes: meta.aiUsageNotes ?? undefined,
        categoryIds: meta.categoryIds,
        graph: {
          nodes: props.currentGraph.nodes as FlowNode[],
          edges: props.currentGraph.edges as FlowEdge[],
        },
        blankedFields: blankedFields as BlankedFieldDTO[],
        lockVersion: props.lockVersion,
      },
      {
        onSuccess: (data) => {
          tellLeftOut(data, blankedFields as BlankedFieldDTO[], props.currentGraph.nodes, manifestById, t);
          props.onSaved(data);
          props.onClose();
        },
        onError: (err: unknown) => {
          // Resolve status from axios error first; fall back to a plain
          // { response: { status } } shape so tests and non-axios rejections
          // are both handled without unsafe casts.
          const axiosStatus = httpStatusOf(err);
          const plainStatus =
            axiosStatus === undefined &&
            err !== null &&
            typeof err === 'object' &&
            'response' in err &&
            err.response !== null &&
            typeof err.response === 'object' &&
            'status' in err.response &&
            typeof err.response.status === 'number'
              ? err.response.status
              : undefined;
          const status = axiosStatus ?? plainStatus;

          if (status === 409) {
            const resp = err !== null && typeof err === 'object' && 'response' in err
              ? (err as { response?: { data?: unknown } }).response
              : undefined;
            // index-1-2: a malformed 409/422 body that fails the shape guard must
            // still surface a banner rather than silently no-op.
            if (isConflictShape(resp?.data)) setConflict(resp.data);
            else setGenericError(messageFor(err, t));
          } else if (status === 422) {
            const resp = err !== null && typeof err === 'object' && 'response' in err
              ? (err as { response?: { data?: unknown } }).response
              : undefined;
            if (isZodErrShape(resp?.data)) setZodErr(resp.data);
            else setGenericError(messageFor(err, t));
          } else {
            setGenericError(messageFor(err, t));
          }
        },
      },
    );
  };

  if (!props.open) return null;

  return (
    <FormDialog
      open={props.open}
      onClose={props.onClose}
      title={t('templateEditor.saveModal.title')}
      size="lg"
      footer={
        <div className="flex gap-2">
          <CancelButton type="button" onClick={props.onClose} disabled={mutation.isPending}>
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton
            type="button"
            disabled={mutation.isPending || !manifestsLoaded || !meta.name.trim()}
            onClick={onSubmit}
          >
            {mutation.isPending ? t('templateEditor.saveModal.saving') : t('templateEditor.saveModal.save')}
          </SaveButton>
        </div>
      }
    >
      {/* 409 concurrency conflict */}
      {conflict && (
        <ConcurrencyConflictBanner
          currentLockVersion={conflict.currentLockVersion}
          yourLockVersion={conflict.yourLockVersion}
          lastUpdatedByUserId={conflict.lastUpdatedByUserId}
          onReload={() => {
            // index-1-6: a hard reload discards unsaved canvas edits, so require
            // an explicit confirm before throwing away the user's work.
            if (window.confirm(t('templateEditor.conflict.reloadConfirm'))) {
              window.location.reload();
            }
          }}
        />
      )}

      {/* 422 Zod validation error */}
      {zodErr && (
        <ZodValidationBanner
          nodeId={zodErr.nodeId}
          fieldName={zodErr.fieldName}
          zodIssues={zodErr.zodIssues}
          // index-1-5: pass the handler through as-is (may be undefined); the
          // banner hides the "Jump to node" affordance when none is wired.
          onJumpToNode={props.onJumpToNode}
        />
      )}

      {/* network / 5xx / 403 generic error */}
      {genericError && (
        <div role="alert" className="rounded border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {genericError}
        </div>
      )}

      <div className="space-y-3">
        {/* Name */}
        <Field>
          <Label htmlFor="save-template-name">{t('templateEditor.saveModal.nameLabel')}</Label>
          <Input
            id="save-template-name"
            placeholder={t('templateEditor.saveModal.namePlaceholder')}
            maxLength={255}
            value={meta.name}
            onChange={(e) => setMeta({ ...meta, name: e.target.value })}
          />
        </Field>

        {/* Description */}
        <Field>
          <Label htmlFor="save-template-desc">{t('templateEditor.saveModal.descLabel')}</Label>
          <Textarea
            id="save-template-desc"
            placeholder={t('templateEditor.saveModal.descPlaceholder')}
            rows={3}
            maxLength={1000}
            value={meta.description ?? ''}
            onChange={(e) => setMeta({ ...meta, description: e.target.value || null })}
          />
        </Field>
      </div>

      {/* Field scanner */}
      <ManifestsGate orgId={null}>
        {rows.length > 0 && (
          <div className="mt-1">
            <ExpandedStripPanel rows={rows} blankedSet={blankedSet} onChange={setBlankedSet} />
          </div>
        )}
      </ManifestsGate>
    </FormDialog>
  );
}
