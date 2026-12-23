import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCatalogLlms, useCatalogModels } from '@kineticflux/token-svc-ui';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import type { MarginReadoutDTO } from '@kineticflux/shared-dto/credit/marginReadout.dto';
import {
  ConfirmDialog,
  Description,
  Field,
  Fieldset,
  Label,
  Select,
  Input,
  Textarea,
  Checkbox,
  PrimaryButton,
  SecondaryButton,
  Banner,
  Text,
} from '@/components/ui';
import {
  useCreateTierRate,
  usePublishTierRate,
  useUpdateTierRateDraft,
  type CreateTierRateBody,
  type TierRateDraft,
} from '@/api/flux/useFluxPricing';
import {
  costPerCreditMicroCents,
  perTypeMarginBps,
  blendedMarginBps,
  bandFor,
  type RateCard,
  type ModelPrice,
} from '@/lib/fluxMargin';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { useOneAtATime } from '@/lib/useOneAtATime';
import { httpStatusOf, messageFor, structuredServerCodeOf } from '@/lib/httpError';
import { MarginColumn } from './MarginColumn';
import { formatMicroCentsUsd } from './formatMicroCentsUsd';
import { TierRateDrafts } from './TierRateDrafts';

// Mirrors token-svc's TierCreditRate entity column defaults
// (`margin_target_bps` 15000 = 1.5x, `margin_floor_bps` 12000 = 1.2x).
const DEFAULT_MARGIN_TARGET_BPS = 15_000;
const DEFAULT_MARGIN_FLOOR_BPS = 12_000;

const TIER_KEYS = Object.values(TierKeyENUM);

/** What the form holds, in the form of a request: of its fields, or of a saved draft. */
const bodyOf = (rate: Omit<CreateTierRateBody, 'rateChangeNote'> & { rateChangeNote?: string | null }): CreateTierRateBody => ({
  tierKey: rate.tierKey,
  version: rate.version,
  provider: rate.provider,
  modelSlug: rate.modelSlug,
  inPerCredit: rate.inPerCredit,
  outPerCredit: rate.outPerCredit,
  cacheReadPerCredit: rate.cacheReadPerCredit,
  cacheWritePerCredit: rate.cacheWritePerCredit,
  marginTargetBps: rate.marginTargetBps,
  marginFloorBps: rate.marginFloorBps,
  rateChangeNote: rate.rateChangeNote || undefined,
  notifyTenants: rate.notifyTenants,
});

/** The draft as it is now, or null when it was deleted, from the refusal to publish another one than was looked at. */
function currentDraftOf(err: unknown): TierRateDraft | null | undefined {
  if (structuredServerCodeOf(err) !== 'TIER_DRAFT_CHANGED') return undefined;
  return (err as { response?: { data?: { current?: TierRateDraft | null } } }).response?.data?.current;
}

export interface TierRateFormProps {
  /** The currently-effective peg's credit value, in micro-cents, or null while unset/loading. */
  creditValueMicroCents: number | null;
}

export function TierRateForm({ creditValueMicroCents }: TierRateFormProps) {
  const { t } = useTranslation('flux');
  const pushAlert = useAlertStore((s) => s.push);
  const publishedBy = useAuthStore((s) => s.user?.userId);

  const [tierKey, setTierKey] = useState<TierKeyENUM>(TierKeyENUM.SWIFT);
  const [version, setVersion] = useState('1.0');
  const [provider, setProvider] = useState('');
  const [modelSlug, setModelSlug] = useState('');
  const [inPerCredit, setInPerCredit] = useState<number>(0);
  const [outPerCredit, setOutPerCredit] = useState<number>(0);
  const [cacheReadPerCredit, setCacheReadPerCredit] = useState<number>(0);
  const [cacheWritePerCredit, setCacheWritePerCredit] = useState<number>(0);
  const [marginTargetBps, setMarginTargetBps] = useState<number>(DEFAULT_MARGIN_TARGET_BPS);
  const [marginFloorBps, setMarginFloorBps] = useState<number>(DEFAULT_MARGIN_FLOOR_BPS);
  const [rateChangeNote, setRateChangeNote] = useState('');
  const [notifyTenants, setNotifyTenants] = useState(false);

  // The saved draft in the form, tagged with the EXACT authoring body that it was saved with.
  // Its tier and version cannot be changed; saving changes this draft (web-032-02).
  // Publishing POSTs only the draft id (the body was persisted server-side at
  // save time), so if ANY authoring input diverges from `signature` the saved
  // draft no longer describes what's on screen — Publish must re-gate to stop
  // it shipping a stale rate card (FIX 1-1). Mirrors the `publishedReadout`
  // signature pattern below.
  const [draft, setDraft] = useState<{ id: string; revision?: number; signature: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  // The server-confirmed readout is snapshotted at publish, together with the
  // exact set of authoring inputs it describes. We derive its visibility from
  // that signature rather than clearing it in an effect (which the
  // react-hooks/set-state-in-effect rule rightly flags) or in every onChange
  // handler — see the derived `serverReadout` below (FIX 2).
  const [publishedReadout, setPublishedReadout] = useState<{
    readout: MarginReadoutDTO;
    signature: string;
  } | null>(null);

  // FIX 2: identity of the authoring inputs the confirmed readout applies to.
  // The moment ANY of these diverge from what was published, the snapshot no
  // longer describes what's on screen, so the derived `serverReadout` below
  // resolves to null and the confirmed block disappears — with zero effects
  // and no per-handler clears.
  const inputSignature = [
    tierKey,
    version,
    provider,
    modelSlug,
    inPerCredit,
    outPerCredit,
    cacheReadPerCredit,
    cacheWritePerCredit,
  ].join('|');
  const serverReadout =
    publishedReadout && publishedReadout.signature === inputSignature ? publishedReadout.readout : null;

  const llms = useCatalogLlms();
  const models = useCatalogModels(provider ? { llm: provider } : {});
  const createTierRate = useCreateTierRate();
  const updateDraft = useUpdateTierRateDraft();
  const isSaving = createTierRate.isPending || updateDraft.isPending;
  const publishTierRate = usePublishTierRate();
  // The answer is about the draft in the form: until it is there, no other one gets there, nor other values.
  const isBusy = isSaving || publishTierRate.isPending;
  const oneAtATime = useOneAtATime();

  const selectedModel = models.data?.items.find((m) => m.slug === modelSlug);
  const modelPrice: ModelPrice | null = selectedModel?.currentPrice
    ? {
        inputMicroCentsPerToken: Number(selectedModel.currentPrice.inputMicroCentsPerToken),
        outputMicroCentsPerToken: Number(selectedModel.currentPrice.outputMicroCentsPerToken),
        cacheReadMicroCentsPerToken: Number(selectedModel.currentPrice.cacheReadMicroCentsPerToken),
        cacheWriteMicroCentsPerToken: Number(selectedModel.currentPrice.cacheWriteMicroCentsPerToken),
      }
    : null;
  const hasPrice = modelSlug !== '' && modelPrice !== null;

  // Live client-side readout (fluxMargin.ts) — recomputed on every keystroke.
  // The server (`marginReadout` on publish) stays the authority; this only
  // drives the preview so the admin sees cost/margin/band before saving.
  const rate: RateCard = { inPerCredit, outPerCredit, cacheReadPerCredit, cacheWritePerCredit };
  // Each *PerCredit rate is a bigint DIVISOR in fluxMargin's
  // `creditsChargedMicro`: `BigInt(rate.inPerCredit)` THROWS a RangeError for a
  // non-integer, and the function also throws for a non-positive divisor. The
  // four fields default to 0 (not yet filled), and the `type=number` inputs
  // accept decimals — so a `1.5` would crash the whole form mid-render and lose
  // all state (FIX 1-2). Gate the live preview on every rate being a POSITIVE
  // INTEGER, mirroring the entity's integer `perCredit` column semantics.
  const rateValues = [inPerCredit, outPerCredit, cacheReadPerCredit, cacheWritePerCredit];
  const ratesValid = rateValues.every((n) => Number.isInteger(n) && n > 0);
  // A non-integer the admin actually typed (0 is the not-yet-filled default,
  // not an error) → surface a validation message rather than silently disabling.
  const hasNonIntegerRate = rateValues.some((n) => n > 0 && !Number.isInteger(n));
  const canPreview =
    hasPrice && ratesValid && creditValueMicroCents !== null && modelPrice !== null;
  const liveCost = canPreview ? costPerCreditMicroCents(rate, modelPrice) : null;
  const liveMargin =
    canPreview && creditValueMicroCents !== null
      ? perTypeMarginBps(rate, modelPrice, creditValueMicroCents)
      : null;
  const liveBlended =
    canPreview && creditValueMicroCents !== null
      ? blendedMarginBps(rate, modelPrice, creditValueMicroCents)
      : null;
  const liveBands =
    liveCost && liveMargin && creditValueMicroCents !== null
      ? {
          input: bandFor(liveMargin.input, liveCost.input, creditValueMicroCents, marginFloorBps),
          output: bandFor(liveMargin.output, liveCost.output, creditValueMicroCents, marginFloorBps),
          cacheRead: bandFor(
            liveMargin.cacheRead,
            liveCost.cacheRead,
            creditValueMicroCents,
            marginFloorBps,
          ),
          cacheWrite: bandFor(
            liveMargin.cacheWrite,
            liveCost.cacheWrite,
            creditValueMicroCents,
            marginFloorBps,
          ),
        }
      : null;

  function buildBody(): CreateTierRateBody {
    return bodyOf({
      tierKey,
      version,
      provider,
      modelSlug,
      inPerCredit,
      outPerCredit,
      cacheReadPerCredit,
      cacheWritePerCredit,
      marginTargetBps,
      marginFloorBps,
      rateChangeNote,
      notifyTenants,
    });
  }

  // Stable signature of the FULL authoring body (rates, tier, provider, model,
  // margins, note, notify) — the complete identity of the draft that would be
  // saved. Compared against the saved draft's captured signature so ANY
  // divergence re-gates Publish (FIX 1-1). Wider than `inputSignature`, which
  // covers only the fields the server readout describes.
  const draftBodySignature = JSON.stringify(buildBody());
  /** What is saved or published already, or was there at first: to load a draft over it loses nothing. */
  const [keptSignature, setKeptSignature] = useState<string | null>(draftBodySignature);
  const [draftToLoad, setDraftToLoad] = useState<TierRateDraft | null>(null);
  const draftMatchesInputs = draft !== null && draft.signature === draftBodySignature;

  // `!publishedBy` is part of the disabled condition so the button's affordance
  // AGREES with `handlePublish`'s guard — previously the guard early-returned on
  // a missing publisher while the button stayed enabled, so a click no-op'd with
  // no feedback (FIX 1-4).
  const publishDisabled =
    !hasPrice || !draftMatchesInputs || isBusy || !publishedBy;

  function loadDraft(rate: TierRateDraft) {
    const signature = JSON.stringify(bodyOf(rate));
    setTierKey(rate.tierKey);
    setVersion(rate.version);
    setProvider(rate.provider);
    setModelSlug(rate.modelSlug);
    setInPerCredit(rate.inPerCredit);
    setOutPerCredit(rate.outPerCredit);
    setCacheReadPerCredit(rate.cacheReadPerCredit);
    setCacheWritePerCredit(rate.cacheWritePerCredit);
    setMarginTargetBps(rate.marginTargetBps);
    setMarginFloorBps(rate.marginFloorBps);
    setRateChangeNote(rate.rateChangeNote ?? '');
    setNotifyTenants(rate.notifyTenants);
    setDraft({ id: rate.id, revision: rate.revision, signature });
    setKeptSignature(signature);
    setDraftToLoad(null);
    setFormError(null);
    setPublishedReadout(null);
  }

  /** The saved draft is there no more: what is on the screen stays, is saved nowhere, and can be saved as a new one. */
  function forgetDraft() {
    setDraft(null);
    setKeptSignature(null);
  }

  /** What to say about a refusal. */
  function draftProblem(err: unknown): string {
    if (draft !== null && httpStatusOf(err) === 404) {
      forgetDraft();
      return t('pricing.form.draftGone');
    }
    const code = structuredServerCodeOf(err);
    if (code === 'TIER_NOT_A_DRAFT') setDraft(null);
    // Not published before it is saved from here or loaded again.
    if (code === 'TIER_DRAFT_CHANGED') setDraft((prev) => prev && { ...prev, signature: '' });
    return messageFor(err, t);
  }

  /** What was typed stays, unlike on a refused publish: it is saved over the other change only if that is asked for once more. */
  function saveProblem(err: unknown): string {
    const now = currentDraftOf(err);
    if (now === undefined) return draftProblem(err);
    if (now === null) {
      forgetDraft();
      return t('pricing.form.draftGone');
    }
    const isPublished = now.status === 'PUBLISHED';
    setDraft(isPublished ? null : { id: now.id, revision: now.revision, signature: '' });
    setKeptSignature(null);
    return t(isPublished ? 'errors:tierNotADraft' : 'pricing.form.draftNotSaved');
  }

  function handleSaveDraft() {
    oneAtATime((done) => {
      setFormError(null);
      setPublishedReadout(null);
      const body = buildBody();
      const onSuccess = (saved: TierRateDraft) => {
        // Tag the draft with the body it was created from so a later edit
        // re-gates Publish (FIX 1-1).
        setDraft({ id: saved.id, revision: saved.revision, signature: draftBodySignature });
        setKeptSignature(draftBodySignature);
        pushAlert({ variant: 'success', title: t('pricing.form.draftSaved') });
      };
      if (draft === null) createTierRate.mutate(body, { onSuccess, onError: (err) => setFormError(draftProblem(err)), onSettled: done });
      else {
        const { tierKey: _tierKey, version: _version, rateChangeNote: note, ...fields } = body;
        updateDraft.mutate({ id: draft.id, body: { ...fields, rateChangeNote: note ?? null, expectedRevision: draft.revision } }, { onSuccess, onError: (err) => setFormError(saveProblem(err)), onSettled: done });
      }
    });
  }

  /** Somebody else has saved, published or deleted the draft: shows what it is now, to be looked at before it is published. */
  function showChanged(now: TierRateDraft | null) {
    if (now) loadDraft(now);
    else forgetDraft();
    const isPublished = now?.status === 'PUBLISHED';
    if (isPublished) setDraft(null);
    setFormError(t(isPublished ? 'errors:tierNotADraft' : now ? 'pricing.form.draftReloaded' : 'pricing.form.draftGone'));
  }

  function handlePublish() {
    // The button is disabled unless a draft matching the on-screen inputs exists
    // AND a publisher is signed in; these guards keep handlePublish honest if it
    // is ever reached anyway — surfacing an error rather than a silent no-op
    // (FIX 1-4). Guarding on `draftMatchesInputs` (not a bare draftId) also
    // means a stale draft can never be published (FIX 1-1).
    if (!draftMatchesInputs || draft === null) return;
    if (!publishedBy) {
      setFormError(t('pricing.form.publisherMissing'));
      return;
    }
    oneAtATime((done) => {
      setFormError(null);
      publishTierRate.mutate(
        // What was looked at, for a published rate is final (web-032-02).
        { id: draft.id, publishedBy, expectedRevision: draft.revision },
        {
          onSuccess: (res) => {
            // Snapshot the readout AGAINST the inputs it describes (FIX 2), so an
            // edit afterward derives it away instead of leaving a stale block.
            setPublishedReadout({ readout: res.marginReadout, signature: inputSignature });
            // A PUBLISHED rate is immutable, so this draft can never be published
            // again. Clearing it flips `publishDisabled` back on (it requires a
            // matching draft), so a stray re-click can't re-POST publish for an
            // already-published id — the admin must Save a fresh draft to publish
            // again. The confirmed readout keeps displaying for the rate that was
            // just published (signature still matches).
            setDraft(null);
            pushAlert({ variant: 'success', title: t('pricing.form.published') });
          },
          onError: (err) => {
            const now = currentDraftOf(err);
            if (now === undefined) setFormError(draftProblem(err));
            else showChanged(now);
          },
          onSettled: done,
        },
      );
    });
  }

  return (
    <div className="space-y-4 rounded-lg border border-zinc-950/10 p-4 dark:border-white/10">
      <TierRateDrafts
        editingId={draft?.id}
        disabled={isBusy}
        onEdit={(rate) => (draftBodySignature === keptSignature ? loadDraft(rate) : setDraftToLoad(rate))}
        onDeleted={(id) => id === draft?.id && forgetDraft()}
      />
      <ConfirmDialog
        open={draftToLoad !== null}
        onClose={() => setDraftToLoad(null)}
        onConfirm={() => draftToLoad && loadDraft(draftToLoad)}
        title={t('pricing.drafts.replaceTitle')}
        description={t('pricing.drafts.replaceBody')}
        confirmLabel={t('pricing.drafts.replaceConfirm')}
        cancelLabel={t('common:actions.cancel')}
      />
      <Text className="font-medium text-fg">{draft ? t('pricing.form.titleEdit', { tier: t(`tierKey.${tierKey}`), version }) : t('pricing.form.title')}</Text>

      <Fieldset disabled={isBusy} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field>
          <Label htmlFor="rate-tierKey">{t('pricing.form.tierKey')}</Label>
          <Select
            id="rate-tierKey"
            value={tierKey}
            disabled={draft !== null}
            onChange={(e) => setTierKey(e.target.value as TierKeyENUM)}
          >
            {TIER_KEYS.map((v) => (
              <option key={v} value={v}>
                {t(`tierKey.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="rate-version">{t('pricing.form.version')}</Label>
          <Input id="rate-version" value={version} disabled={draft !== null} onChange={(e) => setVersion(e.target.value)} />
          {draft && <Description>{t('pricing.form.draftIsFixed')}</Description>}
        </Field>
        <Field>
          <Label htmlFor="rate-provider">{t('pricing.form.provider')}</Label>
          <Select
            id="rate-provider"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value);
              setModelSlug('');
            }}
          >
            <option value="">{t('pricing.form.selectProvider')}</option>
            {provider && !llms.data?.items.some(({ slug }) => slug === provider) && <option value={provider}>{provider}</option>}
            {(llms.data?.items ?? []).map((llm) => (
              <option key={llm.id} value={llm.slug}>
                {llm.displayName}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="rate-model">{t('pricing.form.model')}</Label>
          <Select
            id="rate-model"
            value={modelSlug}
            disabled={!provider}
            onChange={(e) => setModelSlug(e.target.value)}
          >
            <option value="">{t('pricing.form.selectModel')}</option>
            {modelSlug && !selectedModel && <option value={modelSlug}>{modelSlug}</option>}
            {(models.data?.items ?? []).map((m) => (
              <option key={m.id} value={m.slug}>
                {m.displayName}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field>
          <Label htmlFor="rate-inPerCredit">{t('pricing.form.inPerCredit')}</Label>
          <Input
            id="rate-inPerCredit"
            type="number"
            min={1}
            value={inPerCredit}
            onChange={(e) => setInPerCredit(Number(e.target.value))}
          />
        </Field>
        <Field>
          <Label htmlFor="rate-outPerCredit">{t('pricing.form.outPerCredit')}</Label>
          <Input
            id="rate-outPerCredit"
            type="number"
            min={1}
            value={outPerCredit}
            onChange={(e) => setOutPerCredit(Number(e.target.value))}
          />
        </Field>
        <Field>
          <Label htmlFor="rate-cacheReadPerCredit">{t('pricing.form.cacheReadPerCredit')}</Label>
          <Input
            id="rate-cacheReadPerCredit"
            type="number"
            min={1}
            value={cacheReadPerCredit}
            onChange={(e) => setCacheReadPerCredit(Number(e.target.value))}
          />
        </Field>
        <Field>
          <Label htmlFor="rate-cacheWritePerCredit">{t('pricing.form.cacheWritePerCredit')}</Label>
          <Input
            id="rate-cacheWritePerCredit"
            type="number"
            min={1}
            value={cacheWritePerCredit}
            onChange={(e) => setCacheWritePerCredit(Number(e.target.value))}
          />
        </Field>
      </div>

      {modelSlug && models.data && !hasPrice && (
        <Banner intent="warning">{t('pricing.form.noPriceOnFile')}</Banner>
      )}
      {hasNonIntegerRate && (
        <Banner intent="warning">{t('pricing.form.ratesMustBeWhole')}</Banner>
      )}
      {llms.isError && <Banner intent="danger">{t('pricing.form.couldNotLoadProviders')}</Banner>}
      {models.isError && <Banner intent="danger">{t('pricing.form.couldNotLoadCatalog')}</Banner>}

      {liveCost && liveMargin && liveBands && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MarginColumn
              columnKey="input"
              costMicroCents={liveCost.input}
              marginBps={liveMargin.input}
              band={liveBands.input}
            />
            <MarginColumn
              columnKey="output"
              costMicroCents={liveCost.output}
              marginBps={liveMargin.output}
              band={liveBands.output}
            />
            <MarginColumn
              columnKey="cacheRead"
              costMicroCents={liveCost.cacheRead}
              marginBps={liveMargin.cacheRead}
              band={liveBands.cacheRead}
            />
            <MarginColumn
              columnKey="cacheWrite"
              costMicroCents={liveCost.cacheWrite}
              marginBps={liveMargin.cacheWrite}
              band={liveBands.cacheWrite}
            />
          </div>
          {liveBlended !== null && (
            <Text className="text-sm text-muted-fg">
              {t('pricing.margin.blended')}:{' '}
              <span className="font-medium tabular-nums">
                {liveBlended === Number.MAX_SAFE_INTEGER ? '∞' : `${(liveBlended / 10_000).toFixed(2)}×`}
              </span>
            </Text>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field>
          <Label htmlFor="rate-marginTargetBps">{t('pricing.form.marginTargetBps')}</Label>
          <Input
            id="rate-marginTargetBps"
            type="number"
            min={0}
            value={marginTargetBps}
            onChange={(e) => setMarginTargetBps(Number(e.target.value))}
          />
        </Field>
        <Field>
          <Label htmlFor="rate-marginFloorBps">{t('pricing.form.marginFloorBps')}</Label>
          <Input
            id="rate-marginFloorBps"
            type="number"
            min={0}
            value={marginFloorBps}
            onChange={(e) => setMarginFloorBps(Number(e.target.value))}
          />
        </Field>
      </div>

      <Field>
        <Label htmlFor="rate-rateChangeNote">{t('pricing.form.rateChangeNote')}</Label>
        <Textarea
          id="rate-rateChangeNote"
          rows={2}
          value={rateChangeNote}
          onChange={(e) => setRateChangeNote(e.target.value)}
        />
      </Field>

      <span className="flex items-center gap-1.5 text-sm">
        <Checkbox
          aria-label={t('pricing.form.notifyTenants')}
          checked={notifyTenants}
          onChange={setNotifyTenants}
        />
        {t('pricing.form.notifyTenants')}
      </span>
      </Fieldset>

      {formError && (
        <div role="alert">
          <Banner intent="danger">{formError}</Banner>
        </div>
      )}

      {serverReadout && (
        <div data-testid="server-margin-readout" className="rounded-lg border border-zinc-950/10 p-3 dark:border-white/10">
          <Text className="text-sm font-medium text-fg">{t('pricing.margin.serverReadout')}</Text>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <span>{formatMicroCentsUsd(serverReadout.costPerCreditMicroCents.input)}</span>
            <span>{formatMicroCentsUsd(serverReadout.costPerCreditMicroCents.output)}</span>
            <span>{formatMicroCentsUsd(serverReadout.costPerCreditMicroCents.cacheRead)}</span>
            <span>{formatMicroCentsUsd(serverReadout.costPerCreditMicroCents.cacheWrite)}</span>
          </div>
          <Text className="mt-1 text-xs text-muted-fg">
            {t('pricing.margin.blended')}: {(serverReadout.blendedMarginBps / 10_000).toFixed(2)}×
          </Text>
        </div>
      )}

      <div className="flex items-center gap-2">
        <SecondaryButton type="button" onClick={handleSaveDraft} disabled={isBusy}>
          {isSaving ? t('pricing.form.saving') : t('pricing.form.saveDraft')}
        </SecondaryButton>
        {draft && (
          <SecondaryButton type="button" onClick={() => setDraft(null)} disabled={isBusy}>
            {t('pricing.form.asNewVersion')}
          </SecondaryButton>
        )}
        <PrimaryButton type="button" onClick={handlePublish} disabled={publishDisabled}>
          {publishTierRate.isPending ? t('pricing.form.publishing') : t('pricing.form.publish')}
        </PrimaryButton>
      </div>
    </div>
  );
}
