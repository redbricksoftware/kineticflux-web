import { useEffect, useMemo, useRef, useState } from 'react';
import { PermissionENUM, TemplateAttributionENUM, TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';
import { ConsentFeatureKeyENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import { useTranslation } from 'react-i18next';
import type { BlankedFieldDTO } from '@/api/templates/types';
import { tellLeftOut } from '@/modals/shared/tellLeftOut';
import { refusalReasonOf } from '@/lib/httpError';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Banner,
  Input,
  Textarea,
  Field,
  Label,
  Text,
  ConfirmDialog,
} from '@/components/ui';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useConsentGate } from '@/hooks/useConsentGate';
import { ConsentModal } from '@/modals/ConsentModal/ConsentModal';
import { useCreateTemplate } from '@/api/templates/useCreateTemplate';
import { getTemplate } from '@/api/templates/useGetTemplate';
import { useUpdateTemplate } from '@/api/templates/useUpdateTemplate';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { useListCategories } from '@/api/categories/useListCategories';
import { usePublishCommunityTemplate } from '@/api/communityTemplates/usePublishCommunityTemplate';
import { usePublishCommunityTemplateUpdate } from '@/api/communityTemplates/useCommunityTemplateActions';
import { useMyCommunityTemplates } from '@/api/communityTemplates/useMyCommunityTemplates';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { ManifestsGate } from '@/modals/shared/ManifestsGate';
import { useManifests } from '@/hooks/useComponentManifests';
import { ExpandedStripPanel } from '../shared/ExpandedStripPanel';
import { isAlwaysBlanked, scanFields } from '../shared/scanFields';
import type { TemplateRowDTO } from '@/api/templates/types';
import type { PublishCommunityTemplateDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';
import { ConfirmOverwriteDialog } from './ConfirmOverwriteDialog';

// ── 409 conflict resolution ──────────────────────────────────────────────────
// svc answers a duplicate name with a bare unique-violation 409 that carries no
// templateId, so the conflicting row has to be resolved client-side. The index
// it violated is
//   uq_template_name_per_scope UNIQUE (COALESCE("organizationId", NIL_UUID), lower(name))
// — PLATFORM rows (null organizationId) form their own bucket, ORG and COMMUNITY
// rows share their org's. The lookup must therefore key on the SAME pair the
// submit targeted: `PUT /templates/:id` overwrites by id and is scope-agnostic,
// so a same-named row from the other bucket would be overwritten with someone
// else's lockVersion.
//
// Names compare untrimmed on the stored side because `lower(name)` does not trim
// either — a stored " Foo " never collided with a submitted "Foo", so it is not
// the conflicting row.
function sameNameKey(storedName: string, submittedName: string): boolean {
  return storedName.toLowerCase() === submittedName.toLowerCase();
}

function findConflictInBucket(
  rows: TemplateRowDTO[] | undefined,
  submittedName: string,
  submittedOrgId: string | undefined,
): TemplateRowDTO | undefined {
  const bucket = submittedOrgId ?? null;
  return rows?.find(
    (tpl) => (tpl.organizationId ?? null) === bucket && sameNameKey(tpl.name, submittedName),
  );
}

/** The notes for Assist. An overwrite has to send them, because svc replaces the whole template. */
const NOTES = ['aiSummary', 'aiUsageNotes'] as const;

/** Somebody else saved the template since it was read. Sending the same version again can never succeed. */
function isStaleConflict(err: unknown): boolean {
  const res = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  return res?.status === 409 && res.data?.code === 'TEMPLATE_STALE';
}

// ── Form (chrome-less, used by the SaveAsTemplateModal wrapper) ──────────────

export interface SaveAsTemplateFormProps {
  flow: {
    flowId?: string;
    description?: string | null;
    organizationId?: string;
    /** The graph that svc stores: of the published version, or of the draft if there is none. */
    data?: { nodes?: unknown[]; edges?: unknown[] };
    /** The draft is another version than the one in `data`. */
    hasUnpublishedChanges?: boolean;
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
  // Publishing to the community catalog reuses the ORG permission (spec §4),
  // so any canOrg user gets a real choice between Organization and Community
  // — the scope fieldset must appear even when they lack platform eligibility.
  // (eligibleForBoth implies canOrg, so this reduces to `canOrg`; kept as its
  // own named flag for readability at the call site below.)
  const showScopeFieldset = canOrg;
  const defaultScope: TemplateScopeENUM = canOrg ? TemplateScopeENUM.ORG : TemplateScopeENUM.PLATFORM;
  const noEligibleScope = !canPlatform && !canOrg;

  // ── Form state ─────────────────────────────────────────────────────────────

  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState(flow.description ?? '');
  const [scope, setScope] = useState<TemplateScopeENUM>(defaultScope);
  const [attribution, setAttribution] = useState<TemplateAttributionENUM>(TemplateAttributionENUM.ORG_NAME);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [icon, setIcon] = useState('FileText');
  const [gradient, setGradient] = useState('0');

  // ── Community consent gate ────────────────────────────────────────────────
  // Selecting COMMUNITY while the gate is blocked holds the choice in
  // pendingScope until the ConsentModal is acknowledged or cancelled — `scope`
  // itself never changes until acknowledgement, so Cancel is a true no-op.
  const gate = useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES);
  const [pendingScope, setPendingScope] = useState<TemplateScopeENUM | null>(null);

  // Nothing is left to acknowledge (there can be several notices): the held choice takes effect.
  if (pendingScope !== null && !gate.blocked) {
    setScope(pendingScope);
    setPendingScope(null);
  }

  function handleScopeChange(next: TemplateScopeENUM) {
    if (next === TemplateScopeENUM.COMMUNITY && gate.blocked) {
      setPendingScope(next); // hold — modal decides
      return;
    }
    setScope(next);
  }

  // useConsentGate reports `blocked: true` with a NULL notice in two states the
  // ConsentModal below can never surface (it renders only when gate.notice is
  // truthy): while the pending-consents fetch is in flight (gate.loading), and
  // on a fetch error (isError → fail-closed, WEB-BUG-022 — blocked, no notice,
  // not loading). Without feedback, clicking "Publish to community" in either
  // state is a silent no-op — pendingScope is set but nothing shows and scope
  // never changes. Distinguish the two so Community stays unselectable (matching
  // the gate) but the user sees WHY: a pending indicator while loading, an error
  // once the requirements can't be determined.
  const communityConsentPending = gate.loading;
  const communityConsentUnavailable = gate.blocked && !gate.notice && !gate.loading;
  const communityUnselectable = communityConsentPending || communityConsentUnavailable;

  // ── Scan all fields ────────────────────────────────────────────────────────
  // Key manifests off the flow's own org (the community/org publish path is the
  // cross-org leak vector — the manifest-typed secret gate MUST populate here).
  const manifestById = useManifests(flow.organizationId);
  const nodes = useMemo(() => flow.data?.nodes ?? [], [flow.data?.nodes]);
  const rows = useMemo(
    () => scanFields({ nodes: nodes as { id: string; data?: unknown }[] }, manifestById),
    [nodes, manifestById],
  );

  const [blankedSet, setBlankedSet] = useState<Set<string>>(new Set());
  const [nameError, setNameError] = useState<string | null>(null);

  // Overwrite dialog state
  const [conflict, setConflict] = useState<TemplateRowDTO | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Community "already published" confirm-update dialog state
  const [communityConflict, setCommunityConflict] = useState<{ templateId: string; name: string } | null>(null);
  const [communityConfirmOpen, setCommunityConfirmOpen] = useState(false);

  // Autofocus name on mount (each fresh form instance — modal re-opens via key remount)
  useEffect(() => {
    const timer = setTimeout(() => nameRef.current?.focus(), 50);
    return () => clearTimeout(timer);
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
  const publishCommunity = usePublishCommunityTemplate();
  const publishCommunityUpdate = usePublishCommunityTemplateUpdate();
  // Queried against flow.organizationId (the same id every community mutation
  // below is scoped to) rather than gate.orgId — useConsentGate's orgId is a
  // route-derived heuristic (useActiveOrgId) that need not match the flow
  // actually being published from.
  const { data: myCommunityTemplates } = useMyCommunityTemplates(flow.organizationId ?? null);

  // ── Submit helpers ─────────────────────────────────────────────────────────

  const orgId = scope === TemplateScopeENUM.ORG ? flow.organizationId : undefined;

  function buildBaseFields() {
    const blankedFields = rows
      .filter((r) => isAlwaysBlanked(r) || blankedSet.has(`${r.nodeId}::${r.fieldName}`))
      .map((r) => ({ nodeId: r.nodeId, fieldName: r.fieldName }));

    return {
      sourceFlowId: flow.flowId!,
      name: name.trim(),
      description: description.trim() || undefined,
      icon,
      gradient,
      blankedFields,
      categoryIds: selectedCategoryIds,
    };
  }

  const tellWhatIsMissing = (saved: unknown, sent: { blankedFields?: BlankedFieldDTO[] }) => tellLeftOut(saved, sent.blankedFields ?? [], nodes as { id: string; data?: unknown }[], manifestById, t);

  function buildDTO() {
    return {
      ...buildBaseFields(),
      scope,
      organizationId: orgId,
    };
  }

  // Community body carries NO scope/organizationId (spec §4) — the org is
  // conveyed only via the mutation's `orgId` param, not the DTO body.
  function buildCommunityDTO(): PublishCommunityTemplateDTO {
    return {
      ...buildBaseFields(),
      attribution,
    };
  }

  async function handleSubmit() {
    if (!flow.flowId) {
      pushAlert({ variant: 'error', title: t('saveAsTemplate.missingFlowId') });
      return;
    }
    setNameError(null);

    if (scope === TemplateScopeENUM.COMMUNITY) {
      await handleCommunitySubmit();
      return;
    }

    const dto = buildDTO();

    try {
      const saved = await createTemplate.mutateAsync({ orgId, body: dto });
      pushAlert({ variant: 'success', title: t('saveAsTemplate.successSaved', { name: dto.name }) });
      tellWhatIsMissing(saved, dto);
      onSaved?.();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        // web-18-F2: search the full template list (not just createdByMe) so
        // conflicts with shared/platform templates authored by a teammate are
        // also resolved. Only offer the overwrite dialog when the current user
        // owns the conflicting template; otherwise surface a clear "name taken"
        // message that avoids a confusing dead-end.
        const existing = findConflictInBucket(allTemplatesList, dto.name, orgId);
        if (existing && existing.createdBy === currentUserId) {
          setConflict(existing);
          setConfirmOpen(true);
        } else if (existing) {
          setNameError(t('saveAsTemplate.errorNameTaken'));
        } else {
          setNameError(t('saveAsTemplate.errorNameExists'));
        }
      } else {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.errorSave'), description: refusalReasonOf(err, t) });
      }
    }
  }

  // Community scope is only selectable once canOrg is true (same permission
  // as ORG publish), so flow.organizationId is guaranteed present here.
  async function handleCommunitySubmit() {
    const body = buildCommunityDTO();
    try {
      const saved = await publishCommunity.mutateAsync({ orgId: flow.organizationId!, body });
      pushAlert({ variant: 'info', title: t('saveAsTemplate.community.submitted') });
      tellWhatIsMissing(saved, body);
      onSaved?.();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        // svc's 409 is a bare DB-unique-violation conflict with no templateId
        // in the payload — resolve the conflicting row by name against the
        // caller's own published templates, falling back to an id on the
        // error payload if a future svc revision ever adds one. The bucket is
        // implicit here: /templates/community/mine is already scoped to
        // flow.organizationId, the same org this publish targets.
        const existing = myCommunityTemplates?.find((tpl) => sameNameKey(tpl.name, body.name));
        const fallbackId = (err as { response?: { data?: { templateId?: string } } })?.response?.data?.templateId;
        const conflictId = existing?.templateId ?? fallbackId;
        if (conflictId) {
          setCommunityConflict({ templateId: conflictId, name: existing?.name ?? body.name });
          setCommunityConfirmOpen(true);
        } else {
          setNameError(t('saveAsTemplate.errorNameExists'));
        }
      } else {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.errorSave'), description: refusalReasonOf(err, t) });
      }
    }
  }

  async function handleCommunityUpdateConfirm() {
    if (!communityConflict) return;
    const body = buildCommunityDTO();
    try {
      const saved = await publishCommunityUpdate.mutateAsync({
        orgId: flow.organizationId!,
        templateId: communityConflict.templateId,
        body,
      });
      pushAlert({ variant: 'info', title: t('saveAsTemplate.community.submitted') });
      tellWhatIsMissing(saved, body);
      setCommunityConfirmOpen(false);
      setCommunityConflict(null);
      onSaved?.();
    } catch (err: unknown) {
      // Both failure modes here are states the publisher can act on: svc 409s
      // when the row is already SCANNING / has an update staged / is archived,
      // and 404s when it is gone. Flattening them into the generic overwrite
      // error left the user re-clicking a button that could never succeed.
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.community.errorUpdateInReview') });
      } else if (status === 404) {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.community.errorUpdateNotFound') });
      } else {
        pushAlert({ variant: 'error', title: t('saveAsTemplate.errorOverwrite'), description: refusalReasonOf(err, t) });
      }
    }
  }

  async function handleOverwriteConfirm() {
    if (!conflict) return;
    const dto = buildDTO();
    try {
      const saved = await updateTemplate.mutateAsync({
        templateId: conflict.templateId,
        body: {
          sourceFlowId: dto.sourceFlowId,
          name: dto.name,
          description: dto.description,
          // svc replaces the whole template, and this form does not show these two (web-029-02).
          aiSummary: conflict.aiSummary ?? undefined,
          aiUsageNotes: conflict.aiUsageNotes ?? undefined,
          icon: dto.icon,
          gradient: dto.gradient,
          blankedFields: dto.blankedFields,
          categoryIds: dto.categoryIds,
          lockVersion: conflict.lockVersion,
        },
      });
      pushAlert({ variant: 'success', title: t('saveAsTemplate.successUpdated', { name: dto.name }) });
      tellWhatIsMissing(saved, dto);
      setConfirmOpen(false);
      onSaved?.();
    } catch (err: unknown) {
      // A TEMPLATE_STALE 409 means someone else saved between this dialog
      // opening and Overwrite being pressed. Read the template again and leave the
      // dialog open: the next press sends its version, and the notes in it, which
      // this form does not show and would otherwise put back (web-924-04).
      if (isStaleConflict(err)) {
        try {
          const latest = await getTemplate(conflict.templateId);
          const notesChanged = NOTES.some((k) => (latest[k] ?? null) !== (conflict[k] ?? null));
          setConflict({ ...conflict, ...latest });
          pushAlert({
            variant: 'error',
            title: t('saveAsTemplate.errorOverwriteStale'),
            ...(notesChanged && { description: t('saveAsTemplate.staleNotesChanged'), ttl: null }),
          });
        } catch (readError: unknown) {
          // With the old version the next press is refused again, so nothing is lost.
          pushAlert({ variant: 'error', title: t('saveAsTemplate.errorStaleNotRead'), description: refusalReasonOf(readError, t) });
        }
        return;
      }
      pushAlert({ variant: 'error', title: t('saveAsTemplate.errorOverwrite'), description: refusalReasonOf(err, t) });
    }
  }

  const submitting =
    createTemplate.isPending || updateTemplate.isPending || publishCommunity.isPending || publishCommunityUpdate.isPending;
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

        {/* Scope radio — Platform+Org when eligible for both; Org+Community
            whenever canOrg (community publish reuses TEMPLATE_CREATE_ORG) */}
        {showScopeFieldset && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t('saveAsTemplate.scopeLabel')}</legend>
            <div className="flex flex-wrap gap-4">
              {eligibleForBoth && (
                <label className="flex items-center gap-2 text-sm">
                  {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                  <input
                    type="radio"
                    name="template-scope"
                    value={TemplateScopeENUM.PLATFORM}
                    checked={scope === TemplateScopeENUM.PLATFORM}
                    onChange={() => handleScopeChange(TemplateScopeENUM.PLATFORM)}
                  />
                  {t('saveAsTemplate.scopePlatform')}
                </label>
              )}
              {canOrg && (
                <label className="flex items-center gap-2 text-sm">
                  {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                  <input
                    type="radio"
                    name="template-scope"
                    value={TemplateScopeENUM.ORG}
                    checked={scope === TemplateScopeENUM.ORG}
                    onChange={() => handleScopeChange(TemplateScopeENUM.ORG)}
                  />
                  {t('saveAsTemplate.scopeOrg')}
                </label>
              )}
              {canOrg && (
                <label className="flex items-center gap-2 text-sm">
                  {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                  <input
                    type="radio"
                    name="template-scope"
                    value={TemplateScopeENUM.COMMUNITY}
                    checked={scope === TemplateScopeENUM.COMMUNITY}
                    disabled={communityUnselectable}
                    onChange={() => handleScopeChange(TemplateScopeENUM.COMMUNITY)}
                  />
                  {t('saveAsTemplate.scope.community')}
                </label>
              )}
            </div>
            {canOrg && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('saveAsTemplate.scope.communityHint')}</p>
            )}
            {/* Consent-gate feedback so Community is never a silent dead-end
                while its notice can't be shown (loading / fetch error). */}
            {canOrg && communityConsentPending && (
              <p role="status" className="text-xs text-zinc-500 dark:text-zinc-400">
                {t('saveAsTemplate.scope.communityConsentPending')}
              </p>
            )}
            {canOrg && communityConsentUnavailable && (
              <Banner intent="warning" role="alert">
                {t('saveAsTemplate.scope.communityConsentUnavailable')}
              </Banner>
            )}
          </fieldset>
        )}

        {/* Attribution — only once community scope is actually selected */}
        {scope === TemplateScopeENUM.COMMUNITY && (
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">{t('saveAsTemplate.attribution.legend')}</legend>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                <input
                  type="radio"
                  name="template-attribution"
                  value={TemplateAttributionENUM.ORG_NAME}
                  checked={attribution === TemplateAttributionENUM.ORG_NAME}
                  onChange={() => setAttribution(TemplateAttributionENUM.ORG_NAME)}
                />
                {t('saveAsTemplate.attribution.orgName')}
              </label>
              <label className="flex items-center gap-2 text-sm">
                {/* eslint-disable-next-line no-restricted-syntax -- plain local-state radio group; Headless UI Radio onChange(boolean) is incompatible with paired-radio semantics here */}
                <input
                  type="radio"
                  name="template-attribution"
                  value={TemplateAttributionENUM.ANONYMOUS}
                  checked={attribution === TemplateAttributionENUM.ANONYMOUS}
                  onChange={() => setAttribution(TemplateAttributionENUM.ANONYMOUS)}
                />
                {t('saveAsTemplate.attribution.anonymous')}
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

        {flow.hasUnpublishedChanges && <Text className="text-xs">{t('saveAsTemplate.publishedOnly')}</Text>}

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

      {/* Community-templates consent gate — a scope change to COMMUNITY is
          held in pendingScope until acknowledged; Cancel just clears the hold. */}
      {pendingScope === TemplateScopeENUM.COMMUNITY && gate.blocked && gate.notice && gate.orgId && (
        <ConsentModal
          notice={gate.notice}
          orgId={gate.orgId}
          open
          onAcknowledged={gate.markAcknowledged}
          onCancel={() => setPendingScope(null)}
        />
      )}

      {/* Community "already published" confirm-update dialog */}
      {communityConflict && (
        <ConfirmDialog
          open={communityConfirmOpen}
          onClose={() => {
            setCommunityConfirmOpen(false);
            setCommunityConflict(null);
          }}
          onConfirm={() => void handleCommunityUpdateConfirm()}
          title={t('saveAsTemplate.community.confirmUpdateTitle')}
          description={t('saveAsTemplate.community.confirmUpdateBody', { name: communityConflict.name })}
          confirmLabel={t('saveAsTemplate.community.confirmUpdateAction')}
          cancelLabel={t('create.cancel')}
          busy={publishCommunityUpdate.isPending}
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
  const activeOrgId = useActiveOrgId();
  const orgId = flow.organizationId || activeOrgId;
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('saveAsTemplate.title')}
      description={t('saveAsTemplate.dialogDescription')}
      footer={null}
      size="xl"
    >
      {/* Staff who are in no organization: there is no flow to make it from, and nothing would ever load. */}
      {open && !orgId ? <Banner intent="info">{t('saveAsTemplate.noOrganization')}</Banner> : null}
      {open && orgId ? (
        // The form ticks the fields with a suspected secret when it mounts, so it needs the components by then.
        <ManifestsGate orgId={orgId}>
          <SaveAsTemplateForm
            key="open"
            flow={flow}
            onCancel={onClose}
            onSaved={onClose}
          />
        </ManifestsGate>
      ) : null}
    </FormDialog>
  );
}
