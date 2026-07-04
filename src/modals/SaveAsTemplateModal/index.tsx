import { useEffect, useMemo, useRef, useState } from 'react';
import { PermissionENUM, TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Banner,
  Input,
  Textarea,
  Field,
  Label,
} from '@/components/ui';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useCreateTemplate } from '@/api/templates/useCreateTemplate';
import { useUpdateTemplate } from '@/api/templates/useUpdateTemplate';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { useListCategories } from '@/api/categories/useListCategories';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';
import { ExpandedStripPanel } from '../shared/ExpandedStripPanel';
import { scanFields } from '../shared/scanFields';
import type { TemplateRowDTO } from '@/api/templates/types';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';
import { ConfirmOverwriteDialog } from './ConfirmOverwriteDialog';

// ── Form (chrome-less, used by the SaveAsTemplateModal wrapper) ──────────────

export interface SaveAsTemplateFormProps {
  flow: {
    flowId?: string;
    description?: string | null;
    organizationId?: string;
    data?: { nodes?: unknown[]; edges?: unknown[] };
  };
  /** Optional Cancel handler — when omitted, the Cancel button is hidden. */
  onCancel?: () => void;
  /** Called after a successful create or overwrite. */
  onSaved?: () => void;
}

export function SaveAsTemplateForm({ flow, onCancel, onSaved }: SaveAsTemplateFormProps) {
  const { t } = useTranslation('flows');
  const pushAlert = useAlertStore((s) => s.push);
  const hasPermission = useAuthStore((s) => s.hasPermission);

  // ── Eligibility ────────────────────────────────────────────────────────────
  const canPlatform = hasPermission(null, PermissionENUM.TEMPLATE_CREATE_PLATFORM);
  const canOrg =
    !!flow.organizationId &&
    hasPermission(flow.organizationId, PermissionENUM.TEMPLATE_CREATE_ORG);

  const eligibleForBoth = canPlatform && canOrg;
  const defaultScope: TemplateScopeENUM = canOrg ? TemplateScopeENUM.ORG : TemplateScopeENUM.PLATFORM;
  const noEligibleScope = !canPlatform && !canOrg;

  // ── Form state ─────────────────────────────────────────────────────────────

  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState(flow.description ?? '');
  const [scope, setScope] = useState<TemplateScopeENUM>(defaultScope);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [icon, setIcon] = useState('FileText');
  const [gradient, setGradient] = useState('0');

  // ── Scan all fields ────────────────────────────────────────────────────────
  const nodes = useMemo(() => flow.data?.nodes ?? [], [flow.data?.nodes]);
  const rows = useMemo(
    () => scanFields({ nodes: nodes as { id: string; data?: unknown }[] }),
    [nodes],
  );

  // Blank suspected-secret values by default (WEB-SEC-005): a secret-shaped value
  // in a plain-text field starts pre-blanked; the user can untick to keep it.
  const [blankedSet, setBlankedSet] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.kind === 'SECRET_SUSPECTED').map((r) => `${r.nodeId}::${r.fieldName}`)),
  );
  const [nameError, setNameError] = useState<string | null>(null);

  // Overwrite dialog state
  const [conflict, setConflict] = useState<TemplateRowDTO | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Autofocus name on mount (each fresh form instance — modal re-opens via key remount)
  useEffect(() => {
    const t = setTimeout(() => nameRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, []);

  // ── Data hooks ─────────────────────────────────────────────────────────────

  const currentUserId = useAuthStore((s) => s.user?.userId);
  const createTemplate = useCreateTemplate();
  const updateTemplate = useUpdateTemplate();
  // web-18-F2: load all templates (not just createdByMe) so a 409 conflict
  // against a shared/platform template authored by a teammate is also resolved.
  const { data: allTemplatesList } = useListTemplates();
  const { data: categoriesData } = useListCategories();
  const categories = categoriesData ?? [];

  // ── Submit helpers ─────────────────────────────────────────────────────────

  const orgId = scope === TemplateScopeENUM.ORG ? flow.organizationId : undefined;

  function buildDTO() {
    const blankedFields = rows
      .filter((r) => r.kind === 'SECRET_LOCKED' || blankedSet.has(`${r.nodeId}::${r.fieldName}`))
      .map((r) => ({ nodeId: r.nodeId, fieldName: r.fieldName }));

    return {
      sourceFlowId: flow.flowId!,
      name: name.trim(),
      description: description.trim() || undefined,
      icon,
      gradient,
      blankedFields,
      categoryIds: selectedCategoryIds,
      scope,
      organizationId: orgId,
    };
  }

  async function handleSubmit() {
    if (!flow.flowId) {
      pushAlert({ variant: 'error', title: t('saveAsTemplate.missingFlowId') });
      return;
    }
    setNameError(null);
    const dto = buildDTO();

    try {
      await createTemplate.mutateAsync({ orgId, body: dto });
      pushAlert({ variant: 'success', title: t('saveAsTemplate.successSaved', { name: dto.name }) });
      onSaved?.();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        // web-18-F2: search the full template list (not just createdByMe) so
        // conflicts with shared/platform templates authored by a teammate are
        // also resolved. Only offer the overwrite dialog when the current user
        // owns the conflicting template; otherwise surface a clear "name taken"
        // message that avoids a confusing dead-end.
        const existing = allTemplatesList?.find(
          (tpl) => tpl.name.trim().toLowerCase() === dto.name.toLowerCase(),
        );
        if (existing && existing.createdBy === currentUserId) {
          setConflict(existing);
          setConfirmOpen(true);
        } else if (existing) {
          setNameError(t('saveAsTemplate.errorNameTaken'));
        } else {
          setNameError(t('saveAsTemplate.errorNameExists'));
        }
      } else {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.errorSave') });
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
          lockVersion: conflict.lockVersion,
        },
      });
      pushAlert({ variant: 'success', title: t('saveAsTemplate.successUpdated', { name: dto.name }) });
      setConfirmOpen(false);
      onSaved?.();
    } catch {
      pushAlert({ variant: 'error', title: t('saveAsTemplate.errorOverwrite') });
    }
  }

  const submitting = createTemplate.isPending || updateTemplate.isPending;
  const saveDisabled = !name.trim() || noEligibleScope || submitting;

  return (
    <>
      <div className="space-y-4">
        {/* Name */}
        <Field>
          <Label>{t('saveAsTemplate.nameRequired')}</Label>
          <Input
            ref={nameRef}
            placeholder={t('saveAsTemplate.namePlaceholder')}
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
        </Field>

        {/* Description */}
        <Field>
          <Label>{t('saveAsTemplate.descriptionLabel')}</Label>
          <Textarea
            placeholder={t('saveAsTemplate.descriptionPlaceholder')}
            rows={3}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        {/* Scope radio — only when eligible for BOTH */}
        {eligibleForBoth && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t('saveAsTemplate.scopeLabel')}</legend>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm">
                {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                <input
                  type="radio"
                  name="template-scope"
                  value={TemplateScopeENUM.PLATFORM}
                  checked={scope === TemplateScopeENUM.PLATFORM}
                  onChange={() => setScope(TemplateScopeENUM.PLATFORM)}
                />
                {t('saveAsTemplate.scopePlatform')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                <input
                  type="radio"
                  name="template-scope"
                  value={TemplateScopeENUM.ORG}
                  checked={scope === TemplateScopeENUM.ORG}
                  onChange={() => setScope(TemplateScopeENUM.ORG)}
                />
                {t('saveAsTemplate.scopeOrg')}
              </label>
            </div>
          </fieldset>
        )}

        {/* No eligible scope warning */}
        {noEligibleScope && (
          <Banner intent="warning" role="alert">
            {t('saveAsTemplate.noPermission')}
          </Banner>
        )}

        {/* Categories chip picker */}
        {categories.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t('saveAsTemplate.categoriesLabel')}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('saveAsTemplate.categoriesLabel')}>
              {categories.map((cat) => {
                const palette = CATEGORY_PALETTE[cat.color] ?? { bg: 'bg-muted', text: 'text-fg' };
                const selected = selectedCategoryIds.includes(cat.categoryId);
                return (
                  // eslint-disable-next-line no-restricted-syntax -- aria-pressed toggle chip (category multi-select); no Catalyst intent equivalent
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
          <p className="text-sm font-medium">{t('saveAsTemplate.iconLabel')}</p>
          <IconPickerField value={icon} onChange={setIcon} />
        </div>

        {/* Gradient picker */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('saveAsTemplate.colorLabel')}</p>
          <GradientPickerField value={gradient} onChange={setGradient} />
        </div>

        {/* Expanded strip panel — shows when any fields have values */}
        {rows.length > 0 && (
          <ExpandedStripPanel
            rows={rows}
            blankedSet={blankedSet}
            onChange={setBlankedSet}
          />
        )}
      </div>

      <div className="flex justify-end gap-2 pt-4">
        {onCancel && (
          <CancelButton type="button" onClick={onCancel} disabled={submitting}>
            {t('create.cancel')}
          </CancelButton>
        )}
        <SaveButton
          type="button"
          onClick={() => void handleSubmit()}
          disabled={saveDisabled}
        >
          {submitting ? t('saveAsTemplate.saving') : t('saveAsTemplate.submit')}
        </SaveButton>
      </div>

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

// ── Modal wrapper ─────────────────────────────────────────────────────────────

export interface SaveAsTemplateModalProps {
  open: boolean;
  onClose: () => void;
  flow: SaveAsTemplateFormProps['flow'];
}

export function SaveAsTemplateModal({ open, onClose, flow }: SaveAsTemplateModalProps) {
  const { t } = useTranslation('flows');
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('saveAsTemplate.title')}
      description={t('saveAsTemplate.dialogDescription', "Save the current flow as a reusable template. Recognized credential fields (and values that look like secrets) are blanked by default — review the list below and blank anything else you don't want to share.")}
      footer={null}
      size="xl"
    >
      {open ? (
        <SaveAsTemplateForm
          key="open"
          flow={flow}
          onCancel={onClose}
          onSaved={onClose}
        />
      ) : null}
    </FormDialog>
  );
}
