import { useMutation, useQuery } from '@tanstack/react-query';
import type { ComponentChangelogEntry } from '@kineticflux/shared-dto/components/component-changelog.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { Edge, Node } from '@xyflow/react';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

/** The answer types of `@kineticflux/runner/upgrade`, whose package the browser does not have (D122). */
export type UpgradeStatus = 'upgraded' | 'decide' | 'review' | 'unstamped' | 'newer' | 'failed';

export interface UpgradeChange {
  kind: 'changed' | 'added' | 'removed' | 'renamed';
  /** The old name when it was removed or renamed. */
  input: string;
  to?: string;
  old?: unknown;
  new?: unknown;
  /** A secret or a connection: `old` and `new` are left out. */
  secret?: true;
  text?: string;
}

/** A field of another step. */
export interface UpgradeReader {
  nodeId: string;
  input: string;
}

export interface UpgradeQuestion {
  /** With `output` and `shape` the name of an output. */
  input: string;
  /** `output`: an output with this name is gone, and a wire begins there. `shape`: it holds something else now, and `readers` take all of it. */
  about: 'value' | 'wire' | 'missing' | 'output' | 'shape';
  reason: string;
  old?: unknown;
  proposed?: unknown;
  secret?: true;
  readers?: UpgradeReader[];
}

export interface StepUpgrade {
  nodeId: string;
  componentId: string;
  /** null: the step has no version. */
  from: number | null;
  to: number;
  status: UpgradeStatus;
  changes: UpgradeChange[];
  questions: UpgradeQuestion[];
  outputs: { from: string; to: string; wires: number; references: UpgradeReader[] }[];
  /** Values that have another place inside of the outputs. The first name is the output. */
  paths: { from: string[]; to: string[]; exact?: true; references: UpgradeReader[] }[];
  /** Fields that read an output which the step does not have. It does not hold the update back. */
  missingOutputs: { output: string; readers: UpgradeReader[] }[];
  /** Only the breaking ones. */
  entries: ComponentChangelogEntry[];
  failedAt?: number;
}

export type UpgradeDecision = { value: unknown } | { keep: true };

/** What a person answered, by step. */
export interface UpgradeAnswers {
  decisions: Record<string, Record<string, UpgradeDecision>>;
  unstamped: Record<string, 'current' | 'first'>;
}

export type StepNode = Node<ComponentNodeData>;
export interface StepGraph {
  nodes: StepNode[];
  edges: Edge[];
}

export interface ComponentUpgrade {
  /** As it was sent, to compare the canvas with. */
  sent: StepGraph;
  graph: StepGraph;
  steps: StepUpgrade[];
}

async function askUpgrade(orgId: string, flowId: string, graph: StepGraph, answers: UpgradeAnswers, nodeIds?: string[]): Promise<ComponentUpgrade> {
  const { data } = await client.post<Omit<ComponentUpgrade, 'sent'>>(
    `/organizations/${encodeURIComponent(orgId)}/flows/${encodeURIComponent(flowId)}/component-upgrade`,
    { graph, ...answers, ...(nodeIds && { nodeIds }) },
  );
  return { ...data, sent: graph };
}

/**
 * What an update would do to the steps on the canvas. svc saves nothing. `revision` counts the
 * changes of the canvas: the graph itself is no part of the key, for it is large and holds secrets.
 */
export function useUpgradePreview(orgId: string, flowId: string, graphOf: () => StepGraph, answers: UpgradeAnswers, revision: number) {
  return useQuery({
    queryKey: ['org', orgId, 'flow', flowId, 'component-upgrade', revision, answers] as const,
    queryFn: () => askUpgrade(orgId, flowId, graphOf(), answers),
    enabled: Boolean(orgId && flowId),
    // Only for this window, and never asked again by itself.
    gcTime: 0,
    staleTime: Infinity,
    refetchOnMount: 'always',
    placeholderData: (previous) => previous,
  });
}

/** The graph with only these steps updated. */
export function useUpgradeSteps(orgId: string, flowId: string) {
  return useMutation({
    onError: shownByCaller,
    gcTime: 0,
    mutationFn: ({ graph, answers, nodeIds }: { graph: StepGraph; answers: UpgradeAnswers; nodeIds: string[] }) => askUpgrade(orgId, flowId, graph, answers, nodeIds),
  });
}
