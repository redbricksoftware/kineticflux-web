import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowNode, FlowEdge } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import type { BlankedFieldDTO } from '@kineticflux/shared-dto/dist/templates/template.entity';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ExpandedStripPanel } from '@/modals/shared/ExpandedStripPanel';
import { scanFields } from '@/modals/shared/scanFields';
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

// ── Component ─────────────────────────────────────────────────────────────────

export function SaveTemplateModal(props: SaveTemplateModalProps) {
  const { t } = useTranslation('admin');
  const [meta, setMeta] = useState<Metadata>(props.currentMetadata);
  const [blankedSet, setBlankedSet] = useState<Set<string>>(new Set());
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [zodErr, setZodErr] = useState<ZodErrState | null>(null);

  const mutation = useUpdateTemplateMutation(props.templateId);

  const rows = scanFields(props.currentGraph);

  const onSubmit = () => {
    setConflict(null);
    setZodErr(null);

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
          const e = err as { response?: { status?: number; data?: unknown } };
          if (e?.response?.status === 409) {
            setConflict(e.response.data as ConflictState);
          } else if (e?.response?.status === 422) {
            setZodErr(e.response.data as ZodErrState);
          }
        },
      },
    );
  };

  if (!props.open) return null;

  return (
    <Dialog open={props.open} onOpenChange={(isOpen) => { if (!isOpen) props.onClose(); }}>
      <DialogContent className="max-h-[80vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('templateEditor.saveModal.title')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('templateEditor.saveModal.title')}
          </DialogDescription>
        </DialogHeader>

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

        <div className="space-y-3">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="save-template-name">{t('templateEditor.saveModal.nameLabel')}</Label>
            <Input
              id="save-template-name"
              placeholder={t('templateEditor.saveModal.namePlaceholder')}
              maxLength={255}
              value={meta.name}
              onChange={(e) => setMeta({ ...meta, name: e.target.value })}
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="save-template-desc">{t('templateEditor.saveModal.descLabel')}</Label>
            <Textarea
              id="save-template-desc"
              placeholder={t('templateEditor.saveModal.descPlaceholder')}
              rows={3}
              maxLength={1000}
              value={meta.description ?? ''}
              onChange={(e) => setMeta({ ...meta, description: e.target.value || null })}
            />
          </div>
        </div>

        {/* Field scanner */}
        {rows.length > 0 && (
          <div className="mt-1">
            <ExpandedStripPanel rows={rows} blankedSet={blankedSet} onChange={setBlankedSet} />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={props.onClose} disabled={mutation.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button
            type="button"
            disabled={mutation.isPending || !meta.name.trim()}
            onClick={onSubmit}
          >
            {mutation.isPending ? t('templateEditor.saveModal.saving') : t('templateEditor.saveModal.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
