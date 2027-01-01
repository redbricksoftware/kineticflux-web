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
import { usePublishedTiers } from '@/api/tiers/useTierRegistry';
import { modelSourceOf } from '@/lib/tierBadge';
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
  focusInput?: { name: string; token: number };
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

/**
 * The published versions of a tier, the latest one first, as svc sends them: a step without a pinned
 * version runs on the one that was published last, whatever its name is.
 */
function versionsOf(items: readonly TierPublicViewDTO[], tier: string): TierPublicViewDTO[] {
  return items.filter((v) => v.tierKey === tier);
}

/**
 * Bespoke config panel for the `llm` component's canvas node (§12 of
 * `docs/superpowers/specs/2026-07-05-capability-tiers-and-routing-design.md`).
 *
 * The Model-source toggle, the KF-tier controls (tier + version pin), and the
 * BYO controls (provider/model/credential) are all schema-rendered inputs on
 * the runner manifest — `NodeInputForm` already shows/hides them via each
 * input's `activeWhen: { modelSource: ... }`. This panel wraps that generic
 * render and adds what the manifest can't express on its own: a tier can only be
 * chosen when one is published, and an inline build-time error when the tier of
 * the step cannot be used, or can't serve what the step is statically wired to.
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
  focusInput,
  onAssignVertex,
}: Props) {
  const { t } = useTranslation('canvas');

  const { data: publishedTiers } = usePublishedTiers(organizationId);

  const modelSource = modelSourceOf(data);
  const isKfTier = modelSource === ModelSourceENUM.KF_TIER;
  // An older step does not say what it uses, and the form would show the default of today.
  const shownData = useMemo(() => ({ ...data, modelSource }), [data, modelSource]);
  // Nothing to choose from while no tier is published, unless the step is on one.
  const offersTiers = isKfTier || publishedTiers?.items.length !== 0;

  // `versionPin` is a field of its own below, fed from usePublishedTiers: the
  // loadOptions of the component has no versions. The other inputs are split
  // around it, so that it stays right after the tier.
  const { beforeVersionPin, afterVersionPin } = useMemo(() => {
    const filtered = manifest.inputs.filter(
      (i) => i.type !== InputTypeENUM.HANDLE && (offersTiers || i.name !== 'modelSource') && (!('advanced' in i) || i.advanced !== true),
    );
    const idx = filtered.findIndex((i) => i.name === 'versionPin');
    if (idx === -1) return { beforeVersionPin: filtered, afterVersionPin: [] as typeof filtered };
    return { beforeVersionPin: filtered.slice(0, idx), afterVersionPin: filtered.slice(idx + 1) };
  }, [manifest, offersTiers]);

  const tier = typeof data.tier === 'string' ? data.tier : TierKeyENUM.FOCUS;
  const versionPin =
    typeof data.versionPin === 'string' && data.versionPin !== '' ? data.versionPin : undefined;

  const versions = useMemo(() => versionsOf(publishedTiers?.items ?? [], tier), [publishedTiers, tier]);
  const versionOptions = useMemo(() => versions.map((v) => v.version), [versions]);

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

  const selectedTierVersion = versionPin ? versions.find((v) => v.version === versionPin) : versions[0];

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
    if (!isKfTier || !publishedTiers) return undefined;
    const tierLabel = t(`input.tier.${tier}`);
    if (!selectedTierVersion) return t('node.modelSource.notPublished', { tier: tierLabel });
    if (!selectedTierVersion.usable) return t('node.modelSource.notUsable', { tier: tierLabel });
    if (candidateMeetsNeeds(selectedTierVersion.servableCapabilities, staticNeeds)) return undefined;
    if (staticNeeds.tools && !selectedTierVersion.servableCapabilities.supportsToolCalling) {
      return t('node.modelSource.capabilityError.tools', { tier: tierLabel });
    }
    if (staticNeeds.structuredOutput && !selectedTierVersion.servableCapabilities.supportsStructuredOutput) {
      return t('node.modelSource.capabilityError.structuredOutput', { tier: tierLabel });
    }
    return t('node.modelSource.capabilityError.generic', { tier: tierLabel });
  }, [isKfTier, publishedTiers, selectedTierVersion, staticNeeds, tier, t]);

  return (
    <div className="flex flex-col gap-3">
      <NodeInputForm
        manifest={{ ...manifest, inputs: beforeVersionPin }}
        data={shownData}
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
        focusInput={focusInput}
        onAssignVertex={onAssignVertex}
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
        data={shownData}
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
        focusInput={focusInput}
        onAssignVertex={onAssignVertex}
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
    </div>
  );
}
