import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';

/** Manifest `name` of the llm component — the only component with tier routing. */
const LLM_MANIFEST_NAME = 'llm';

export interface TierBadgeInfo {
  tier: TierKeyENUM;
  /** Only set when the vertex pinned a specific published version; unpinned resolves at run time. */
  versionPin?: string;
}

/**
 * Derives the opaque tier-badge info (tier + optional version pin) for a
 * component-node's data, or undefined when the node isn't a KF-tier-routed
 * llm vertex (any other component, or an llm vertex on BYO).
 *
 * Mirrors `LlmModelSourceConfigPanel`'s own default resolution (modelSource
 * defaults to KF_TIER, tier defaults to FOCUS) so the badge and the config
 * panel never disagree about which tier an unconfigured llm vertex is using.
 */
export function deriveLlmTierBadge(
  manifestName: string | undefined,
  data: Record<string, unknown>,
): TierBadgeInfo | undefined {
  if (manifestName !== LLM_MANIFEST_NAME) return undefined;
  const modelSource = typeof data.modelSource === 'string' ? data.modelSource : ModelSourceENUM.KF_TIER;
  if (modelSource !== ModelSourceENUM.KF_TIER) return undefined;
  const tier = typeof data.tier === 'string' ? (data.tier as TierKeyENUM) : TierKeyENUM.FOCUS;
  const versionPin = typeof data.versionPin === 'string' && data.versionPin !== '' ? data.versionPin : undefined;
  return { tier, versionPin };
}
