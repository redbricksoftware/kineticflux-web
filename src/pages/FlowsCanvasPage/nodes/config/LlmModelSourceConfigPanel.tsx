import { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import type { TierPublicViewDTO } from '@kineticflux/shared-dto/tiers/tierPublicView.dto';
import { NodeInputForm } from '../NodeInputForm';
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

  const nonAdvanced = useMemo(
    () =>
      manifest.inputs.filter(
        (i) => i.type !== InputTypeENUM.HANDLE && (!('advanced' in i) || i.advanced !== true),
      ),
    [manifest],
  );

  const modelSource =
    typeof data.modelSource === 'string' ? data.modelSource : ModelSourceENUM.KF_TIER;
  const isKfTier = modelSource === ModelSourceENUM.KF_TIER;
  const tier = typeof data.tier === 'string' ? data.tier : TierKeyENUM.FOCUS;
  const versionPin =
    typeof data.versionPin === 'string' && data.versionPin !== '' ? data.versionPin : undefined;

  const { data: publishedTiers } = usePublishedTiers(isKfTier ? organizationId : undefined);
  const { data: rateCard } = useCreditRateCard(isKfTier ? organizationId : undefined);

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
        manifest={{ ...manifest, inputs: nonAdvanced }}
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
