import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';

/** Manifest `name` of the llm component — the only component with tier routing. */
const LLM_MANIFEST_NAME = 'llm';

export interface TierBadgeInfo {
  tier: TierKeyENUM;
  /** Only set when the vertex pinned a specific published version; unpinned resolves at run time. */
  versionPin?: string;
}

/** From this version of the llm component on, a step that says nothing uses a provider of the organization. */
const BYO_BY_DEFAULT_SINCE = 9;

/**
 * Where the model of an llm step comes from. Up to version 8, and in a step without a version, the
 * default was the capability tier, and the saved step does not say so. Runs keep it that way (the
 * `kineticflux.llm` migrator of the runner), so it is shown that way too.
 */
export function modelSourceOf(data: Record<string, unknown>): string {
  if (typeof data.modelSource === 'string') return data.modelSource;
  const { componentVersion } = data;
  return typeof componentVersion === 'number' && componentVersion >= BYO_BY_DEFAULT_SINCE ? ModelSourceENUM.BYO : ModelSourceENUM.KF_TIER;
}

/**
 * What a step holds, for everything that asks which of its inputs apply: an older llm step does not say
 * that it is on a tier, and the default of today would ask it for a connection. The same object for any other step.
 */
export function withModelSource(manifestName: string | undefined, data: Record<string, unknown>): Record<string, unknown> {
  if (manifestName !== LLM_MANIFEST_NAME) return data;
  const modelSource = modelSourceOf(data);
  return modelSource === data.modelSource ? data : { ...data, modelSource };
}

/**
 * Derives the opaque tier-badge info (tier + optional version pin) for a
 * component-node's data, or undefined when the node isn't a KF-tier-routed
 * llm vertex (any other component, or an llm vertex on BYO).
 *
 * `LlmModelSourceConfigPanel` reads the model source with the same function,
 * so the badge and the config panel never disagree.
 */
export function deriveLlmTierBadge(
  manifestName: string | undefined,
  data: Record<string, unknown>,
): TierBadgeInfo | undefined {
  if (manifestName !== LLM_MANIFEST_NAME) return undefined;
  if (modelSourceOf(data) !== ModelSourceENUM.KF_TIER) return undefined;
  const tier = typeof data.tier === 'string' ? (data.tier as TierKeyENUM) : TierKeyENUM.FOCUS;
  const versionPin = typeof data.versionPin === 'string' && data.versionPin !== '' ? data.versionPin : undefined;
  return { tier, versionPin };
}
