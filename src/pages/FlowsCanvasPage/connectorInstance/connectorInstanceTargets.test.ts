import { describe, expect, it } from 'vitest';
import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { assignInstances, deriveConnectorInstanceTargets } from './connectorInstanceTargets';

const connection = (name: string, vendor: string, activeWhen?: Record<string, string>) => ({ name, type: 'CONNECTOR_INSTANCE', vendor, activeWhen });
const choice = (name: string, value: string) => ({ name, type: 'DROPDOWN', value, options: [] });
const manifests = new Map(
  [
    { componentId: 'http', inputs: [connection('connectorInstanceId', 'generic_http')] },
    { componentId: 'download', inputs: [connection('httpConnection', 'generic_http')] },
    {
      componentId: 'rag',
      inputs: [
        choice('embeddingProvider', 'openai'),
        choice('vectorProvider', 'pgvector'),
        connection('openai', 'openai', { embeddingProvider: 'openai' }),
        connection('cohere', 'cohere', { embeddingProvider: 'cohere' }),
        connection('postgres', 'postgres', { vectorProvider: 'pgvector' }),
      ],
    },
    { componentId: 'llm', inputs: [choice('source', 'TIER'), connection('anthropic', 'anthropic', { source: 'BYO' })] },
  ].map((m) => [m.componentId, m as unknown as ComponentManifestDTO]),
);
const node = (id: string, componentId: string, data: object = {}): Node => ({ id, position: { x: 0, y: 0 }, data: { componentId, ...data } });
const inputsOf = (n: Node) => deriveConnectorInstanceTargets([n], manifests).map((t) => t.inputName);

describe('deriveConnectorInstanceTargets', () => {
  it('has one target for each active connection of a step (web-037-02)', () => {
    expect(inputsOf(node('r', 'rag', { embeddingProvider: 'cohere', vectorProvider: 'pgvector' }))).toEqual(['cohere', 'postgres']);
  });

  it('counts a choice that nobody made as its default, as the run does', () => {
    expect(inputsOf(node('r', 'rag'))).toEqual(['openai', 'postgres']);
  });

  it('has one for each connection that a choice from another step may ask for (svc-940-01)', () => {
    const edge = { source: 'x', target: 'r', targetHandle: 'embeddingProvider' };
    expect(deriveConnectorInstanceTargets([node('r', 'rag')], manifests, [edge]).map((t) => t.inputName)).toEqual(['openai', 'cohere', 'postgres']);
    expect(deriveConnectorInstanceTargets([node('r', 'rag')], manifests, [{ ...edge, target: 'other' }]).map((t) => t.inputName)).toEqual(['openai', 'postgres']);
  });

  it('asks no connection of an older llm step that does not say that it is on a tier', () => {
    const llm = { componentId: 'kineticflux.llm', name: 'llm', inputs: [choice('modelSource', 'BYO'), connection('anthropicCredential', 'anthropic', { modelSource: 'BYO' })] };
    const targetsOf = (data: object) => deriveConnectorInstanceTargets([node('l', llm.componentId, data)], new Map([[llm.componentId, llm as unknown as ComponentManifestDTO]]));
    expect(targetsOf({ componentVersion: 8 })).toEqual([]);
    expect(targetsOf({ componentVersion: 9 })).toHaveLength(1);
  });

  it('has none for a step that uses no connection as it is set', () => {
    expect(inputsOf(node('l', 'llm'))).toEqual([]);
    expect(inputsOf(node('l', 'llm', { source: 'BYO' }))).toEqual(['anthropic']);
  });
});

describe('assignInstances', () => {
  it('writes the connection into the input that each step has for it (web-037-03)', () => {
    const nodes = [node('a', 'http'), node('b', 'download'), node('c', 'llm')];
    const targets = deriveConnectorInstanceTargets(nodes, manifests).map((t) => ({ ...t, instanceId: 'ci' }));
    const result = assignInstances(nodes, targets);
    expect(result.map((n) => n.data)).toEqual([
      { componentId: 'http', connectorInstanceId: 'ci' },
      { componentId: 'download', httpConnection: 'ci' },
      { componentId: 'llm' },
    ]);
    expect(result[2]).toBe(nodes[2]);
  });

  it('writes several connections of one step', () => {
    const nodes = [node('r', 'rag')];
    const targets = deriveConnectorInstanceTargets(nodes, manifests).map((t) => ({ ...t, instanceId: `ci-${t.vendor}` }));
    expect(assignInstances(nodes, targets)[0]?.data).toMatchObject({ openai: 'ci-openai', postgres: 'ci-postgres' });
  });

  it('leaves nothing behind when a connection is taken away: a run refuses an empty text as an id', () => {
    const nodes = [node('a', 'http', { connectorInstanceId: 'ci', url: 'https://api.example.com' })];
    const targets = deriveConnectorInstanceTargets(nodes, manifests).map((t) => ({ ...t, instanceId: '' }));
    const [cleared] = assignInstances(nodes, targets);
    expect(cleared?.data).toStrictEqual({ componentId: 'http', url: 'https://api.example.com' });
    expect(deriveConnectorInstanceTargets([cleared!], manifests)[0]?.currentInstanceId).toBe('');
  });
});
