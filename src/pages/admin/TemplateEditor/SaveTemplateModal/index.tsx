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
import { scanFields } from '@/modals/shared/scanFields';
import { useManifests } from '@/hooks/useComponentManifests';
import { useUpdateTemplateMutation } from '../api/useUpdateTemplateMutation';
import { ConcurrencyConflictBanner } from './ConcurrencyConflictBanner';
import { ZodValidationBanner } from './ZodValidationBanner';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Metadata {
  name: string;
  description: string | null;
  icon: string | null;
  gradient: string | null;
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
  /** Called with the new lockVersion returned by the server on success. */
  onSaved: (newLockVersion: number) => void;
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

  const mutation = useUpdateTemplateMutation(props.templateId);

  // Manifests drive the secret-field scan (scanFields). The active-org route
  // heuristic resolves the platform admin's org for the global component
  // catalog; svc re-blanks server-authoritatively regardless, so this is a
  // best-effort UI aid, not the security boundary.
  const manifestById = useManifests();
  const rows = scanFields(props.currentGraph, manifestById);

  const onSubmit = () => {
    setConflict(null);
    setZodErr(null);
    setGenericError(null);

    // Build the blankedFields list — always include SECRET_LOCKED rows.
    const blankedKeysSeen = new Set<string>(blankedSet);
    for (const r of rows) {
      if (r.kind === 'SECRET_LOCKED') {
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
          props.onSaved(data.lockVersion);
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
            if (isConflictShape(resp?.data)) setConflict(resp.data);
          } else if (status === 422) {
            const resp = err !== null && typeof err === 'object' && 'response' in err
              ? (err as { response?: { data?: unknown } }).response
              : undefined;
            if (isZodErrShape(resp?.data)) setZodErr(resp.data);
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
            disabled={mutation.isPending || !meta.name.trim()}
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
          onReload={() => window.location.reload()}
        />
      )}

      {/* 422 Zod validation error */}
      {zodErr && (
        <ZodValidationBanner
          nodeId={zodErr.nodeId}
          fieldName={zodErr.fieldName}
          zodIssues={zodErr.zodIssues}
          onJumpToNode={(id) => props.onJumpToNode?.(id)}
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
      {rows.length > 0 && (
        <div className="mt-1">
          <ExpandedStripPanel rows={rows} blankedSet={blankedSet} onChange={setBlankedSet} />
        </div>
      )}
    </FormDialog>
  );
}
