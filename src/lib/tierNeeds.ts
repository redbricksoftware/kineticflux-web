import type { ModelCapabilityDTO } from '@kineticflux/shared-dto/tiers/modelCapability.dto';

/**
 * Pure capability-need predicate for the canvas' build-time capability check
 * (§5/§12 of `docs/superpowers/specs/2026-07-05-capability-tiers-and-routing-design.md`).
 *
 * DUPLICATES runner's `engine/llm.ts` `candidateMeetsNeeds` — `web/` cannot
 * import `@kineticflux/runner` (see CLAUDE.md), so this is a deliberate,
 * tested duplication of the pure predicate, not the source of truth. The
 * server enforces the real gate at publish time (422); this only drives the
 * canvas' pre-emptive inline hint. Keep in lockstep with
 * `runner/src/engine/llm.ts` if that predicate changes.
 *
 * Unlike the runtime `RequestNeeds`, this omits `vision` and
 * `estimatedPromptTokens` — those are only knowable from actual message
 * content/size at run time, not statically on the canvas (§5).
 */
export interface StaticCapabilityNeeds {
  tools: boolean;
  structuredOutput: boolean;
}

/** True when a tier's servable capabilities satisfy the statically-known needs. */
export function candidateMeetsNeeds(
  cap: ModelCapabilityDTO,
  needs: StaticCapabilityNeeds,
): boolean {
  if (needs.tools && !cap.supportsToolCalling) return false;
  if (needs.structuredOutput && !cap.supportsStructuredOutput) return false;
  return true;
}

/** Minimal shape of a canvas node the needs-derivation walks — a subset of xyflow's `Node` + `ComponentNodeData`. */
export interface NeedsCanvasNode {
  id: string;
  data: Record<string, unknown>;
}

/** Minimal shape of a canvas edge the needs-derivation walks — a subset of xyflow's `Edge`. */
export interface NeedsCanvasEdge {
  source: string;
  target: string;
  targetHandle?: string | null;
}

/** Minimal shape of a manifest input the needs-derivation reads. */
export interface NeedsInputDefinition {
  name: string;
  type: string;
}

/** Minimal shape of a manifest the needs-derivation reads. */
export interface NeedsManifest {
  inputs: readonly NeedsInputDefinition[];
}

/**
 * Derive the statically-knowable capability needs for an `llm` node's
 * emitted client.
 *
 * The `llm` component itself declares no tools/schema inputs — only its
 * downstream consumers do (`agent`'s `tools` HANDLE input; `llm-extract`'s
 * `schema` JSON_SCHEMA input) — so this walks the outgoing edges from
 * `llmNodeId` to see what the LlmClient is actually used for:
 *   - a downstream node has a HANDLE input named `tools` with an inbound
 *     edge into it → `tools: true` (the step has tools bound).
 *   - a downstream node has a JSON_SCHEMA input with a non-empty value →
 *     `structuredOutput: true` (the step requests structured output).
 *
 * Generic over the downstream manifest's input names/types (not hardcoded to
 * `agent`/`llm-extract`) so any future component that wires an `llm` client
 * into a `tools` handle or a JSON_SCHEMA input picks up the same check.
 */
export function deriveStaticNeedsForLlmNode(
  llmNodeId: string,
  nodes: ReadonlyArray<NeedsCanvasNode>,
  edges: ReadonlyArray<NeedsCanvasEdge>,
  manifestsById: ReadonlyMap<string, NeedsManifest>,
): StaticCapabilityNeeds {
  const needs: StaticCapabilityNeeds = { tools: false, structuredOutput: false };
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const downstreamIds = new Set(edges.filter((e) => e.source === llmNodeId).map((e) => e.target));

  for (const targetId of downstreamIds) {
    const targetNode = nodeById.get(targetId);
    if (!targetNode) continue;
    const componentId =
      typeof targetNode.data.componentId === 'string' ? targetNode.data.componentId : undefined;
    const manifest = componentId ? manifestsById.get(componentId) : undefined;
    if (!manifest) continue;

    for (const input of manifest.inputs) {
      if (input.type === 'HANDLE' && input.name === 'tools') {
        const wired = edges.some((e) => e.target === targetId && e.targetHandle === 'tools');
        if (wired) needs.tools = true;
      }
      if (input.type === 'JSON_SCHEMA') {
        const value = targetNode.data[input.name];
        if (value && typeof value === 'object' && Object.keys(value as object).length > 0) {
          needs.structuredOutput = true;
        }
      }
    }
  }

  return needs;
}
