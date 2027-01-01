import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { TEST_RUN_INPUT_KEY_PREFIX } from '@/lib/signedInTabStorage';

const FLOW_INPUT_TRIGGER_ID = 'generic.flow_input_trigger';
const MANUAL_TRIGGER_ID = 'generic.manual_trigger';
const WEBHOOK_TRIGGER_ID = 'generic.webhook_trigger';

/**
 * What a trigger reads its test data from. `webhook`: body, headers and query.
 * `vendor`: the event of a vendor, as JSON text in `data`. `other`: its own fields.
 */
type TriggerInputKind = 'webhook' | 'vendor' | 'other';

export interface FlowTriggerOption {
  id: string;
  label: string;
  kind: TriggerInputKind;
}

interface NodeLike {
  id: string;
  data?: Record<string, unknown>;
}

interface EdgeLike {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export function readLastTestRunInput(flowId: string, triggerId: string): string | null {
  try {
    return sessionStorage.getItem(`${TEST_RUN_INPUT_KEY_PREFIX}${flowId}:${triggerId}`);
  } catch {
    return null;
  }
}

export function writeLastTestRunInput(flowId: string, triggerId: string, rawJson: string): void {
  try {
    sessionStorage.setItem(`${TEST_RUN_INPUT_KEY_PREFIX}${flowId}:${triggerId}`, rawJson);
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function inputKindOf(componentId: string, manifest: ComponentManifestDTO): TriggerInputKind {
  if (componentId === WEBHOOK_TRIGGER_ID) return 'webhook';
  return manifest.webhookSignature === true ? 'vendor' : 'other';
}

/**
 * Lists non-Flow-Input trigger nodes in the flow, classified as webhook vs other.
 */
export function findFlowTriggers(
  nodes: ReadonlyArray<NodeLike>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): FlowTriggerOption[] {
  const rawTriggers: Array<{ id: string; baseLabel: string; kind: TriggerInputKind }> = [];

  for (const node of nodes) {
    const componentId = node.data?.componentId;
    if (typeof componentId !== 'string') continue;
    if (componentId === FLOW_INPUT_TRIGGER_ID || componentId === MANUAL_TRIGGER_ID) continue;
    const manifest = manifestsById.get(componentId);
    if (!manifest || manifest.kind !== ComponentKindENUM.TRIGGER) continue;
    rawTriggers.push({
      id: node.id,
      baseLabel: manifest.displayName || componentId || node.id,
      kind: inputKindOf(componentId, manifest),
    });
  }

  const labelCounts = new Map<string, number>();
  for (const item of rawTriggers) {
    labelCounts.set(item.baseLabel, (labelCounts.get(item.baseLabel) ?? 0) + 1);
  }

  const seen = new Map<string, number>();
  return rawTriggers.map((item) => {
    const total = labelCounts.get(item.baseLabel) ?? 1;
    if (total <= 1) return { id: item.id, label: item.baseLabel, kind: item.kind };
    const idx = (seen.get(item.baseLabel) ?? 0) + 1;
    seen.set(item.baseLabel, idx);
    return { id: item.id, label: `${item.baseLabel} #${idx}`, kind: item.kind };
  });
}

/**
 * Wraps parsed test data under the trigger vertex ID matching svc/runner rootInputs.
 */
export function buildTriggerRunInputs(
  trigger: FlowTriggerOption,
  parsedValue: unknown,
): Record<string, unknown> {
  if (trigger.kind === 'webhook') {
    return {
      [trigger.id]: {
        body: parsedValue,
        headers: {},
        query: {},
      },
    };
  }
  if (trigger.kind === 'vendor') return { [trigger.id]: { data: JSON.stringify(parsedValue) } };
  return { [trigger.id]: parsedValue };
}

/**
 * Extracts the JSON body string from a webhook trigger's latest vertex output
 * envelope (`{ body, headers, query }`), or null when none is available.
 */
export function extractWebhookBodyJson(output: unknown): string | null {
  if (!output || typeof output !== 'object' || !('body' in output)) return null;
  const body = (output as { body?: unknown }).body;
  if (body === undefined) return null;
  return JSON.stringify(body, null, 2);
}

/**
 * Finds a Data Mapper sample payload ONLY when the mapper connects directly
 * from the given trigger node's output into the mapper's `source` input.
 */
export function findTriggerMapperSampleJson(
  trigger: FlowTriggerOption,
  nodes: ReadonlyArray<NodeLike>,
  edges: ReadonlyArray<EdgeLike>,
): string | null {
  // The outputs of a vendor's trigger are parts of the event, not the event.
  if (trigger.kind === 'vendor') return null;
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  for (const edge of edges) {
    if (edge.source !== trigger.id) continue;
    if (edge.targetHandle !== 'source') continue;
    if (trigger.kind === 'webhook' && edge.sourceHandle !== 'body') continue;

    const target = nodeById.get(edge.target);
    const data = target?.data;
    if (!data || data.componentId !== 'core.data-mapper') continue;

    const config = (data.config ?? (data.inputs as Record<string, unknown> | undefined)?.config) as
      | { source?: { kind?: string; data?: unknown } }
      | undefined;
    if (
      config?.source?.kind !== 'sample' ||
      config.source.data === undefined ||
      config.source.data === null
    ) {
      continue;
    }

    if (trigger.kind === 'webhook') {
      return JSON.stringify(config.source.data, null, 2);
    }

    const samplePayload = edge.sourceHandle
      ? { [edge.sourceHandle]: config.source.data }
      : config.source.data;
    return JSON.stringify(samplePayload, null, 2);
  }

  return null;
}
