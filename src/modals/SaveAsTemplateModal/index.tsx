import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PermissionENUM, TemplateScopeENUM } from '@integrationbuilder/shared-dto';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useCreateTemplate } from '@/api/templates/useCreateTemplate';
import { useUpdateTemplate } from '@/api/templates/useUpdateTemplate';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { useListCategories } from '@/api/categories/useListCategories';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';
import { scanBlankableFields } from './scanBlankableFields';
import type { BlankableFieldInfo } from './scanBlankableFields';
import type { TemplateRowDTO } from '@/api/templates/types';
import IconPickerField from './IconPickerField';
import GradientPickerField from './GradientPickerField';
import StripPanel from './StripPanel';
import { ConfirmOverwriteDialog } from './ConfirmOverwriteDialog';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SaveAsTemplateModalProps {
  open: boolean;
  onClose: () => void;
  flow: {
    flowId?: string;
    description?: string | null;
    organizationId?: string;
    data?: { nodes?: unknown[]; edges?: unknown[] };
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function isPasswordField(info: BlankableFieldInfo, nodes: unknown[]): boolean {
  const node = nodes.find((n: unknown) => {
    if (!n || typeof n !== 'object') return false;
    return (n as Record<string, unknown>).id === info.nodeId;
  });
  if (!node) return false;
  const data = (node as Record<string, unknown>).data;
  if (!data || typeof data !== 'object') return false;
  const nodeInner = (data as Record<string, unknown>).node;
  if (!nodeInner || typeof nodeInner !== 'object') return false;
  const template = (nodeInner as Record<string, unknown>).template;
  if (!template || typeof template !== 'object') return false;
  const fcfg = (template as Record<string, unknown>)[info.fieldName];
  return !!fcfg && typeof fcfg === 'object' && (fcfg as Record<string, unknown>).password === true;
}

// ── Component ────────────────────────────────────────────────────────────────

export function SaveAsTemplateModal({ open, onClose, flow }: SaveAsTemplateModalProps) {
  if (!open) return null;
  return <SaveAsTemplateModalInner key="open" open={open} onClose={onClose} flow={flow} />;
}

function SaveAsTemplateModalInner({ open, onClose, flow }: SaveAsTemplateModalProps) {
  const pushAlert = useAlertStore((s) => s.push);
  const userPermissions = useAuthStore((s) => s.userPermissions);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  // ── Eligibility ────────────────────────────────────────────────────────────
  // Simplification: we don't enumerate per-org memberships; we check the permission
  // generally and treat ORG scope with flow.organizationId. This is acceptable
  // because the catalog flows clone within their own org (noted in report).
  const canPlatform = hasPermission(null, PermissionENUM.TEMPLATE_CREATE_PLATFORM);
  const canOrg =
    !!flow.organizationId &&
    hasPermission(flow.organizationId, PermissionENUM.TEMPLATE_CREATE_ORG);

  // Also check if user has org permission globally (any entry with TEMPLATE_CREATE_ORG)
  const canOrgGeneral = useMemo(
    () =>
      userPermissions.some(
        (e) =>
          e.organizationId !== null &&
          e.permissions.includes(PermissionENUM.TEMPLATE_CREATE_ORG),
      ),
    [userPermissions],
  );

  const eligibleForBoth = canPlatform && (canOrg || canOrgGeneral);

  // Default scope: prefer ORG when the user can save there, else Platform
  const defaultScope: TemplateScopeENUM =
    canOrg || canOrgGeneral ? TemplateScopeENUM.ORG : TemplateScopeENUM.PLATFORM;

  const noEligibleScope = !canPlatform && !canOrg && !canOrgGeneral;

  // ── Form state ─────────────────────────────────────────────────────────────

  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState(flow.description ?? '');
  const [scope, setScope] = useState<TemplateScopeENUM>(defaultScope);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [icon, setIcon] = useState('FileText');
  const [gradient, setGradient] = useState('0');
  const [stripOpen, setStripOpen] = useState(false);
  const [keptKeys, setKeptKeys] = useState<Set<string>>(new Set());
  const [nameError, setNameError] = useState<string | null>(null);

  // Overwrite dialog state
  const [conflict, setConflict] = useState<TemplateRowDTO | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Autofocus name on open
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => nameRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [open]);

  // ── Scan blankable fields ──────────────────────────────────────────────────

  const nodes = flow.data?.nodes ?? [];
  const scanResult = useMemo(
    () =>
      scanBlankableFields({
        nodes: nodes as unknown[],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(nodes)],
  );

  const isLocked = useCallback(
    (info: BlankableFieldInfo) => isPasswordField(info, nodes as unknown[]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nodes],
  );

  function handleToggle(nodeId: string, fieldName: string) {
    const k = `${nodeId}:${fieldName}`;
    setKeptKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) {
        next.delete(k);
      } else {
        next.add(k);
      }
      return next;
    });
  }

  function handleBulkToggle(mode: 'blank' | 'keep') {
    if (mode === 'blank') {
      setKeptKeys(new Set());
    } else {
      const allKeys = new Set(scanResult.map((f) => `${f.nodeId}:${f.fieldName}`));
      setKeptKeys(allKeys);
    }
  }

  // ── Data hooks ─────────────────────────────────────────────────────────────

  const createTemplate = useCreateTemplate();
  const updateTemplate = useUpdateTemplate();
  const { data: templatesList } = useListTemplates({ createdByMe: true });
  const { data: categoriesData } = useListCategories();
  const categories = categoriesData ?? [];

  // ── Submit helpers ─────────────────────────────────────────────────────────

  const orgId = scope === TemplateScopeENUM.ORG ? flow.organizationId : undefined;

  function buildDTO() {
    return {
      sourceFlowId: flow.flowId!,
      name: name.trim(),
      description: description.trim() || undefined,
      icon,
      gradient,
      blankedFields: scanResult
        .filter((f) => !keptKeys.has(`${f.nodeId}:${f.fieldName}`))
        .map((f) => ({ nodeId: f.nodeId, fieldName: f.fieldName })),
      categoryIds: selectedCategoryIds,
      scope,
      organizationId: orgId,
    };
  }

  async function handleSubmit() {
    if (!flow.flowId) {
      pushAlert({ variant: 'error', title: 'Flow ID is missing' });
      return;
    }
    setNameError(null);
    const dto = buildDTO();

    try {
      await createTemplate.mutateAsync({ orgId, body: dto });
      pushAlert({ variant: 'success', title: `Template "${dto.name}" saved` });
      onClose();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        const existing = templatesList?.find(
          (t) => t.name.trim().toLowerCase() === dto.name.toLowerCase(),
        );
        if (existing) {
          setConflict(existing);
          setConfirmOpen(true);
        } else {
          setNameError('A template with that name already exists.');
        }
      } else {
        pushAlert({ variant: 'error', title: 'Failed to save template' });
      }
    }
  }

  async function handleOverwriteConfirm() {
    if (!conflict) return;
    const dto = buildDTO();
    try {
      await updateTemplate.mutateAsync({
        templateId: conflict.templateId,
        body: {
          sourceFlowId: dto.sourceFlowId,
          name: dto.name,
          description: dto.description,
          icon: dto.icon,
          gradient: dto.gradient,
          blankedFields: dto.blankedFields,
          categoryIds: dto.categoryIds,
        },
      });
      pushAlert({ variant: 'success', title: `Template "${dto.name}" updated` });
      setConfirmOpen(false);
      onClose();
    } catch {
      pushAlert({ variant: 'error', title: 'Failed to overwrite template' });
    }
  }

  const submitting = createTemplate.isPending || updateTemplate.isPending;
  const saveDisabled = !name.trim() || noEligibleScope || submitting;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <>
      <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Name */}
            <div className="space-y-1.5">
              <Label htmlFor="template-name">Name *</Label>
              <Input
                id="template-name"
                ref={nameRef}
                placeholder="Template name"
                maxLength={255}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                aria-invalid={!!nameError}
                aria-describedby={nameError ? 'template-name-error' : undefined}
              />
              {nameError && (
                <p id="template-name-error" role="alert" className="text-xs text-red-600">
                  {nameError}
                </p>
              )}
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <Label htmlFor="template-description">Description</Label>
              <Textarea
                id="template-description"
                placeholder="Optional description"
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {/* Scope radio — only when eligible for BOTH */}
            {eligibleForBoth && (
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Scope</legend>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="template-scope"
                      value={TemplateScopeENUM.PLATFORM}
                      checked={scope === TemplateScopeENUM.PLATFORM}
                      onChange={() => setScope(TemplateScopeENUM.PLATFORM)}
                    />
                    Platform
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="template-scope"
                      value={TemplateScopeENUM.ORG}
                      checked={scope === TemplateScopeENUM.ORG}
                      onChange={() => setScope(TemplateScopeENUM.ORG)}
                    />
                    Organization
                  </label>
                </div>
              </fieldset>
            )}

            {/* No eligible scope warning */}
            {noEligibleScope && (
              <div role="alert" className="rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
                You do not have permission to create templates. Contact your administrator.
              </div>
            )}

            {/* Categories chip picker */}
            {categories.length > 0 && (
              <div className="space-y-1.5">
                <Label>Categories</Label>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Categories">
                  {categories.map((cat) => {
                    const palette = CATEGORY_PALETTE[cat.color] ?? { bg: 'bg-muted', text: 'text-fg' };
                    const selected = selectedCategoryIds.includes(cat.categoryId);
                    return (
                      <button
                        key={cat.categoryId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setSelectedCategoryIds((prev) =>
                            selected
                              ? prev.filter((id) => id !== cat.categoryId)
                              : [...prev, cat.categoryId],
                          );
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-medium transition-opacity ${palette.bg} ${palette.text} ${
                          selected ? 'opacity-100 ring-2 ring-offset-1 ring-current' : 'opacity-60 hover:opacity-100'
                        }`}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Icon picker */}
            <div className="space-y-1.5">
              <Label>Icon</Label>
              <IconPickerField value={icon} onChange={setIcon} />
            </div>

            {/* Gradient picker */}
            <div className="space-y-1.5">
              <Label>Color</Label>
              <GradientPickerField value={gradient} onChange={setGradient} />
            </div>

            {/* Strip Panel */}
            {scanResult.length > 0 && (
              <StripPanel
                fields={scanResult}
                keptKeys={keptKeys}
                onToggle={handleToggle}
                open={stripOpen}
                onOpenChange={setStripOpen}
                isLocked={isLocked}
                onBulkToggle={handleBulkToggle}
              />
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={saveDisabled}
            >
              {submitting ? 'Saving...' : 'Save as template'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Overwrite confirm dialog */}
      {conflict && (
        <ConfirmOverwriteDialog
          open={confirmOpen}
          templateName={conflict.name}
          description={conflict.description}
          updatedAt={String(conflict.updatedAt)}
          submitting={updateTemplate.isPending}
          onCancel={() => {
            setConfirmOpen(false);
            setConflict(null);
          }}
          onConfirm={() => void handleOverwriteConfirm()}
        />
      )}
    </>
  );
}
