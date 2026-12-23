import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { usePublicCatalogLlms } from '@kineticflux/token-svc-ui';
import {
  useTierOrgConfig,
  useUpdateTierOrgConfig,
  usePublishedTiers,
} from '@/api/tiers/useTierRegistry';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  PageHeader,
  Section,
  LoadingState,
  ErrorState,
  SecondaryButton,
  SaveButton,
  Checkbox,
  Switch,
  Banner,
  Text,
} from '@/components/ui';
import { TierBadge } from '@/components/common/TierBadge';

/**
 * Minimum number of allowlisted providers the client enforces before even
 * attempting a save. The server independently enforces the real invariant
 * (no PATCH may leave any PUBLISHED tier with zero eligible providers) and
 * returns 400 with a descriptive message when it would — see the inline
 * `saveError` banner below. The client can't reproduce that per-tier check
 * because provider↔tier candidate mappings are deliberately not exposed to
 * org admins (opaque tier badges — see `TierPublicViewDTO`'s doc comment);
 * it can only catch the one case any allowlist shrink risks universally:
 * dropping below 2 providers total.
 */
const MIN_PROVIDERS = 2;

export function TierPolicyPage() {
  const { t } = useTranslation('settings');
  const { orgId = '' } = useParams<{ orgId: string }>();
  const cfg = useTierOrgConfig(orgId);
  const llms = usePublicCatalogLlms();
  const tiers = usePublishedTiers(orgId);
  const update = useUpdateTierOrgConfig(orgId);
  const pushAlert = useAlertStore((s) => s.push);

  const [allowlist, setAllowlist] = useState<Set<string> | null>(null);
  // An empty list on the server means: no restriction. That is a choice of its own here.
  const [allowAll, setAllowAll] = useState(true);
  const [disclosure, setDisclosure] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // React-blessed "adjust state on prop change" pattern: compare a signature
  // during render and sync local state in one shot when it changes, instead
  // of a useEffect + setState (flagged by react-hooks/set-state-in-effect).
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  // The sentinel is a literal `0`, NOT derived from `cfg.dataUpdatedAt` at
  // mount — react-query's `dataUpdatedAt` starts at 0 before the first fetch
  // but can already be a real (non-zero) cached timestamp on mount if this
  // query was warm from a prior navigation. Seeding the sentinel from
  // `cfg.dataUpdatedAt` itself would make that warm-cache case equal its own
  // starting value and skip the very sync it's meant to trigger.
  const [prevDataUpdatedAt, setPrevDataUpdatedAt] = useState(0);
  if (cfg.dataUpdatedAt !== prevDataUpdatedAt) {
    setPrevDataUpdatedAt(cfg.dataUpdatedAt);
    if (cfg.data) {
      setAllowlist(new Set(cfg.data.providerAllowlist));
      setAllowAll(cfg.data.providerAllowlist.length === 0);
      setDisclosure(cfg.data.modelDisclosure);
    }
  }

  if (cfg.isPending || llms.isLoading) {
    return <LoadingState label={t('state.loading')} />;
  }
  if (cfg.isError) {
    return (
      <ErrorState
        title={t('state.networkError')}
        action={
          <SecondaryButton type="button" onClick={() => void cfg.refetch()}>
            {t('state.retry')}
          </SecondaryButton>
        }
      />
    );
  }

  const providers = llms.data?.items ?? [];
  const selectedCount = allowlist?.size ?? 0;
  const belowMinimum = !allowAll && selectedCount < MIN_PROVIDERS;
  const publishedTiers = tiers.data?.items ?? [];

  const saved = cfg.data;
  const nextAllowlist = allowAll ? [] : Array.from(allowlist ?? []);
  const changes = {
    ...(nextAllowlist.length !== saved.providerAllowlist.length || nextAllowlist.some((slug) => !saved.providerAllowlist.includes(slug))
      ? { providerAllowlist: nextAllowlist }
      : {}),
    ...(disclosure !== saved.modelDisclosure ? { modelDisclosure: disclosure } : {}),
  };
  const isUnchanged = Object.keys(changes).length === 0;

  function changeAllowAll(next: boolean) {
    setAllowAll(next);
    // Begins with what is in effect: every provider.
    if (!next && selectedCount === 0) setAllowlist(new Set(providers.map((p) => p.slug)));
    setSaveError(null);
  }

  function toggleProvider(slug: string) {
    setAllowlist((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
    setSaveError(null);
  }

  async function handleSave() {
    if (!allowlist) return;
    setSaveError(null);
    try {
      await update.mutateAsync(changes);
      pushAlert({ variant: 'success', title: t('tierPolicy.toast.saved') });
    } catch (err: unknown) {
      setSaveError(messageFor(err, t));
    }
  }

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title={t('tierPolicy.title')} description={t('tierPolicy.description')} />

      <Section title={t('tierPolicy.providers.title')}>
        <Text className="mb-3">{t('tierPolicy.providers.subtitle')}</Text>
        <div className="mb-3 flex items-center justify-between gap-4 rounded border border-border p-3">
          <span>
            <Text className="font-medium text-fg">{t('tierPolicy.providers.allowAll')}</Text>
            <Text className="text-xs">{t('tierPolicy.providers.allowAllHelp')}</Text>
          </span>
          <Switch checked={allowAll} onChange={changeAllowAll} aria-label={t('tierPolicy.providers.allowAll')} />
        </div>
        {!allowAll && <ul className="divide-y divide-border rounded border border-border">
          {providers.map((p) => (
            <li key={p.slug} className="flex items-center gap-2 px-3 py-2">
              <Checkbox
                aria-label={t('tierPolicy.providers.toggleAria', { provider: p.displayName })}
                checked={allowlist?.has(p.slug) ?? false}
                onChange={() => toggleProvider(p.slug)}
              />
              <span className="text-sm text-fg">{p.displayName}</span>
            </li>
          ))}
        </ul>}

        {publishedTiers.length > 0 && (
          <div className="mt-3 space-y-1">
            <Text className="text-xs font-medium text-muted-fg">
              {t('tierPolicy.publishedTiers.title')}
            </Text>
            <ul className="space-y-1">
              {publishedTiers.map((tv) => (
                <li key={`${tv.tierKey}-${tv.version}`} className="flex items-center gap-2 text-xs text-muted-fg">
                  <TierBadge tier={tv.tierKey} versionPin={tv.version} />
                  {/*
                    NOTE: this count is the org-wide allowlist size, not a true
                    per-tier remaining count — candidate↔provider mappings are
                    deliberately opaque to org admins (see MIN_PROVIDERS doc
                    comment above), so it's the only "remaining providers"
                    number the client can honestly compute. It still tells the
                    admin exactly what they need to know: if it drops to zero,
                    every published tier (including this one) is unservable.
                  */}
                  <span>{allowAll ? t('tierPolicy.providers.allAllowed') : t('tierPolicy.providers.remainingHint', { count: selectedCount })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {belowMinimum && (
          <Banner intent="warning" role="alert" className="mt-3">
            {t('tierPolicy.providers.belowMinimum', { min: MIN_PROVIDERS })}
          </Banner>
        )}
      </Section>

      <Section title={t('tierPolicy.disclosure.title')}>
        <div className="flex items-center justify-between gap-4 rounded border border-border p-3">
          <span>
            <Text className="font-medium text-fg">{t('tierPolicy.disclosure.label')}</Text>
            <Text className="text-xs">{t('tierPolicy.disclosure.description')}</Text>
          </span>
          <Switch
            checked={disclosure}
            onChange={(checked) => {
              setDisclosure(checked);
              setSaveError(null);
            }}
            aria-label={t('tierPolicy.disclosure.label')}
          />
        </div>
      </Section>

      {saveError && (
        <Banner intent="danger" role="alert" data-testid="tier-policy-save-error">
          {saveError}
        </Banner>
      )}

      <div className="flex items-center gap-2">
        <SaveButton
          type="button"
          disabled={belowMinimum || isUnchanged || update.isPending || !allowlist}
          onClick={() => void handleSave()}
        >
          {t('tierPolicy.save')}
        </SaveButton>
      </div>
    </div>
  );
}
