import { useEffect, useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import type { TierPublicViewDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';
import { NodeInputForm } from '../NodeInputForm';
import { InputRow } from '../inputs/InputRow';
import { usePublishedTiers, useCreditRateCard } from '@/api/tiers/useTierRegistry';
import { candidateMeetsNeeds, deriveStaticNeedsForLlmNode } from '@/lib/tierNeeds';

interface IncomingEdgeInfo {
  upstreamLabel: string;
  sourceHandle: string;
  upstreamNodeId: string;
}

interface Props {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  nodeId: string;
  flowId?: string;
  onChange: (inputName: string, value: unknown) => void;
  onNormalize?: (inputName: string, value: unknown) => void;
  incomingByInput?: Map<string, IncomingEdgeInfo>;
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  readOnly?: boolean;
  allNodes?: ReadonlyArray<Node>;
  allEdges?: ReadonlyArray<Edge>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
}

/** Highest published version for a tier, compared numerically (versions are plain integers-as-strings). */
function latestVersionFor(items: readonly TierPublicViewDTO[], tier: string): TierPublicViewDTO | undefined {
  return items
    .filter((v) => v.tierKey === tier)
    .sort((a, b) => Number(b.version) - Number(a.version))[0];
}

/**
 * Published version strings for a tier, newest first (same numeric-string
 * comparator as `latestVersionFor`).
 *
 * IMPORTANT-1 (Flux B final whole-branch review): runner's
 * `LlmComponent.loadOptions` returns `[]` for every input except `'model'`,
 * so the `versionPin` manifest input's `loadOptions: { source: 'svc' }`
 * declaration is a dead path — the canvas "Version" dropdown could never
 * populate. Fixed web-only (runner untouched): this panel feeds the options
 * directly from `usePublishedTiers`, which already powers the rate card and
 * capability-error checks below.
 */
function versionsForTier(items: readonly TierPublicViewDTO[], tier: string): string[] {
  return items
    .filter((v) => v.tierKey === tier)
    .map((v) => v.version)
    .sort((a, b) => Number(b) - Number(a));
}

/**
 * Bespoke config panel for the `llm` component's canvas node (§12 of
 * `docs/superpowers/specs/2026-07-05-capability-tiers-and-routing-design.md`).
 *
 * The Model-source toggle, the KF-tier controls (tier + version pin), and the
 * BYO controls (provider/model/credential) are all schema-rendered inputs on
 * the runner manifest — `NodeInputForm` already shows/hides them via each
 * input's `activeWhen: { modelSource: ... }`. This panel wraps that generic
 * render and adds the two things the manifest can't express on its own: the
 * tier's public rate card, and an inline build-time error when the node is
 * statically wired to a capability the selected tier can't serve.
 */
export function LlmModelSourceConfigPanel({
  manifest,
  data,
  organizationId,
  nodeId,
  flowId,
  onChange,
  onNormalize,
  incomingByInput,
  placeholders,
  readOnly,
  allNodes,
  allEdges,
  manifestsById,
}: Props) {
  const { t } = useTranslation('canvas');

  // IMPORTANT-1: `versionPin` is rendered as a bespoke field below (fed from
  // usePublishedTiers) instead of through NodeInputForm's generic
  // loadOptions-backed dropdown, which can never populate for this input
  // (see versionsForTier's doc comment). Split the remaining inputs around it
  // so NodeInputForm still renders every OTHER field in manifest-declared
  // order — the Version field lands in the same visual position (right after
  // Capability tier) it would have occupied inline.
  const { beforeVersionPin, afterVersionPin } = useMemo(() => {
    const filtered = manifest.inputs.filter(
      (i) => i.type !== InputTypeENUM.HANDLE && (!('advanced' in i) || i.advanced !== true),
    );
    const idx = filtered.findIndex((i) => i.name === 'versionPin');
    if (idx === -1) return { beforeVersionPin: filtered, afterVersionPin: [] as typeof filtered };
    return { beforeVersionPin: filtered.slice(0, idx), afterVersionPin: filtered.slice(idx + 1) };
  }, [manifest]);

  const modelSource =
    typeof data.modelSource === 'string' ? data.modelSource : ModelSourceENUM.KF_TIER;
  const isKfTier = modelSource === ModelSourceENUM.KF_TIER;
  const tier = typeof data.tier === 'string' ? data.tier : TierKeyENUM.FOCUS;
  const versionPin =
    typeof data.versionPin === 'string' && data.versionPin !== '' ? data.versionPin : undefined;

  const { data: publishedTiers } = usePublishedTiers(isKfTier ? organizationId : undefined);
  const { data: rateCard } = useCreditRateCard(isKfTier ? organizationId : undefined);

  const versionOptions = useMemo(
    () => versionsForTier(publishedTiers?.items ?? [], tier),
    [publishedTiers, tier],
  );

  // Auto-correct a stale pin (tier switched, or the pinned version was
  // retired) back to "latest" — mirrors DropdownInput's auto-correction
  // effect, except the empty/unset value ("latest") is always valid here, so
  // there is no equivalent to falling back to options[0]. Only once the published
  // tiers are known: until then no pin is in the list.
  useEffect(() => {
    if (!isKfTier || readOnly || !publishedTiers) return;
    if (versionPin !== undefined && !versionOptions.includes(versionPin)) {
      (onNormalize ?? onChange)('versionPin', '');
    }
  }, [isKfTier, readOnly, publishedTiers, versionPin, versionOptions, onNormalize, onChange]);

  const selectedTierVersion = useMemo(() => {
    const items = publishedTiers?.items ?? [];
    if (versionPin) return items.find((v) => v.tierKey === tier && v.version === versionPin);
    return latestVersionFor(items, tier);
  }, [publishedTiers, tier, versionPin]);

  const staticNeeds = useMemo(
    () =>
      deriveStaticNeedsForLlmNode(
        nodeId,
        (allNodes ?? []).map((n) => ({ id: n.id, data: n.data as Record<string, unknown> })),
        (allEdges ?? []).map((e) => ({ source: e.source, target: e.target, targetHandle: e.targetHandle })),
        manifestsById ?? new Map(),
      ),
    [nodeId, allNodes, allEdges, manifestsById],
  );

  const capabilityError = useMemo(() => {
    if (!isKfTier || !selectedTierVersion) return undefined;
    if (candidateMeetsNeeds(selectedTierVersion.servableCapabilities, staticNeeds)) return undefined;
    const tierLabel = t(`input.tier.${tier}`);
    if (staticNeeds.tools && !selectedTierVersion.servableCapabilities.supportsToolCalling) {
      return t('node.modelSource.capabilityError.tools', { tier: tierLabel });
    }
    if (staticNeeds.structuredOutput && !selectedTierVersion.servableCapabilities.supportsStructuredOutput) {
      return t('node.modelSource.capabilityError.structuredOutput', { tier: tierLabel });
    }
    return t('node.modelSource.capabilityError.generic', { tier: tierLabel });
  }, [isKfTier, selectedTierVersion, staticNeeds, tier, t]);

  const rateCardRows = useMemo(() => {
    if (!isKfTier || !selectedTierVersion) return [];
    // token-svc's publish semantics allow multiple PUBLISHED versions of the
    // same tier to coexist (publish never retires siblings) — filtering by
    // tierKey alone would blend rows from superseded versions together with
    // no column to distinguish them. Filter on the already-resolved version
    // (`selectedTierVersion` handles both the pinned and latest-published
    // cases above) so the card always shows exactly one version's rates.
    const items = rateCard?.items ?? [];
    return items.filter(
      (row) => row.tierKey === tier && row.version === selectedTierVersion.version,
    );
  }, [isKfTier, rateCard, tier, selectedTierVersion]);

  return (
    <div className="flex flex-col gap-3">
      <NodeInputForm
        manifest={{ ...manifest, inputs: beforeVersionPin }}
        data={data}
        organizationId={organizationId}
        nodeId={nodeId}
        flowId={flowId}
        onChange={onChange}
        onNormalize={onNormalize}
        incomingByInput={incomingByInput}
        placeholders={placeholders}
        readOnly={readOnly}
        allNodes={allNodes as Array<{ id: string; type?: string; data: Record<string, unknown> }> | undefined}
        allEdges={allEdges as Array<{ source: string; target: string }> | undefined}
        manifests={manifestsById}
      />

      {isKfTier && (
        <div data-testid="llm-tier-version-pin" data-input-row data-input-name="versionPin" className="px-2.5">
          <InputRow label={t('node.modelSource.versionPin.label')} required={false} info={t('node.modelSource.versionPin.info')}>
            <select
              value={versionPin ?? ''}
              onChange={(e) => onChange('versionPin', e.target.value)}
              disabled={readOnly}
              aria-label={t('node.modelSource.versionPin.label')}
              className="w-full rounded border border-input bg-card-bg text-fg px-1.5 py-1 text-[11px]"
            >
              <option value="">{t('node.modelSource.versionPin.latest')}</option>
              {versionPin !== undefined && !versionOptions.includes(versionPin) && <option value={versionPin}>{versionPin}</option>}
              {versionOptions.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </InputRow>
        </div>
      )}

      <NodeInputForm
        manifest={{ ...manifest, inputs: afterVersionPin }}
        data={data}
        organizationId={organizationId}
        nodeId={nodeId}
        flowId={flowId}
        onChange={onChange}
        onNormalize={onNormalize}
        incomingByInput={incomingByInput}
        placeholders={placeholders}
        readOnly={readOnly}
        allNodes={allNodes as Array<{ id: string; type?: string; data: Record<string, unknown> }> | undefined}
        allEdges={allEdges as Array<{ source: string; target: string }> | undefined}
        manifests={manifestsById}
      />

      {isKfTier && capabilityError && (
        <div
          role="alert"
          data-testid="llm-tier-capability-error"
          className="flex items-start gap-1.5 rounded border border-red-300 bg-red-50 px-2.5 py-2 text-[11px] text-red-800 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{capabilityError}</span>
        </div>
      )}

      {isKfTier && (
        <div data-testid="llm-tier-rate-card" className="flex flex-col gap-1.5 px-2.5">
          <p className="text-[11px] font-medium text-fg">{t('node.modelSource.rateCard.title')}</p>
          {rateCardRows.length === 0 ? (
            <p className="text-[11px] italic text-muted-fg">{t('node.modelSource.rateCard.empty')}</p>
          ) : (
            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-[10px]">
                <thead>
                  <tr className="border-b border-border bg-muted text-left text-muted-fg">
                    <th className="px-1.5 py-1 font-medium">{t('node.modelSource.rateCard.column.model')}</th>
                    <th className="px-1.5 py-1 font-medium">{t('node.modelSource.rateCard.column.inPerCredit')}</th>
                    <th className="px-1.5 py-1 font-medium">{t('node.modelSource.rateCard.column.outPerCredit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rateCardRows.map((row) => (
                    <tr key={`${row.version}-${row.provider}-${row.modelSlug}`} className="border-b border-border last:border-0">
                      <td className="px-1.5 py-1 text-fg">{row.modelSlug}</td>
                      <td className="px-1.5 py-1 text-fg">{row.inPerCredit}</td>
                      <td className="px-1.5 py-1 text-fg">{row.outPerCredit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
