import { describe, it, expect } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { applyUpstreamFlipOnLoad } from './applyUpstreamFlipOnLoad';
import { EMPTY_DATA_MAPPER_CONFIG } from './defaults';

function dmNode(id: string, config: DataMapperConfigDTO = EMPTY_DATA_MAPPER_CONFIG): Node {
  return {
    id,
    position: { x: 0, y: 0 },
    type: 'COMPONENT_NODE',
    data: { componentId: 'core.data-mapper', componentVersion: 1, config },
  };
}

function agentNode(id: string): Node {
  return {
    id,
    position: { x: 0, y: 0 },
    type: 'COMPONENT_NODE',
    data: { componentId: 'kineticflux.agent', componentVersion: 1 },
  };
}

function sourceEdge(from: string, fromHandle: string, to: string): Edge {
  return {
    id: `${from}-${to}`,
    source: from,
    sourceHandle: fromHandle,
    target: to,
    targetHandle: 'source',
  };
}

describe('applyUpstreamFlipOnLoad', () => {
  it('flips an unconfigured DataMapper whose source input is wired', () => {
    const nodes = [agentNode('agent-1'), dmNode('dm-1')];
    const edges = [sourceEdge('agent-1', 'response', 'dm-1')];
    const next = applyUpstreamFlipOnLoad(nodes, edges);
    expect(next).not.toBe(nodes);
    const dm = next.find((n) => n.id === 'dm-1')!;
    const cfg = (dm.data as { config: DataMapperConfigDTO }).config;
    expect(cfg.source).toEqual({
      kind: 'upstream',
      vertexId: 'agent-1',
      outputName: 'response',
      inferred: { kind: 'object', optional: false, fields: {} },
      data: null,
      capturedFromRunId: null,
      capturedAt: null,
    });
  });

  it('is a no-op when no DataMapper needs a flip', () => {
    const nodes = [agentNode('agent-1'), agentNode('agent-2')];
    const edges = [sourceEdge('agent-1', 'response', 'agent-2')];
    expect(applyUpstreamFlipOnLoad(nodes, edges)).toBe(nodes);
  });

  it('is a no-op when the DataMapper has no edge wired to source', () => {
    const nodes = [agentNode('agent-1'), dmNode('dm-1')];
    const edges: Edge[] = [];
    expect(applyUpstreamFlipOnLoad(nodes, edges)).toBe(nodes);
  });

  it('is a no-op when the DataMapper already points at the same upstream', () => {
    const upstream: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      source: {
        kind: 'upstream',
        vertexId: 'agent-1',
        outputName: 'response',
        inferred: { kind: 'object', optional: false, fields: { x: { kind: 'scalar', scalarType: 'string', optional: false } } },
        data: { x: 'cached' },
        capturedFromRunId: 'fr-1',
        capturedAt: '2026-05-15T12:00:00.000Z',
      },
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', upstream)];
    const edges = [sourceEdge('agent-1', 'response', 'dm-1')];
    expect(applyUpstreamFlipOnLoad(nodes, edges)).toBe(nodes);
  });

  it('preserves an authored DataMapper (mappings.length > 0) even with edge wired', () => {
    const authored: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      mappings: [{ id: 'm1', scope: '$', sourcePath: '$.a', targetPath: '$.b', transforms: [] }],
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', authored)];
    const edges = [sourceEdge('agent-1', 'response', 'dm-1')];
    expect(applyUpstreamFlipOnLoad(nodes, edges)).toBe(nodes);
  });

  it.each([
    ['a pasted sample', { kind: 'sample', data: { a: 1 }, inferred: { kind: 'object', optional: false, fields: { a: { kind: 'scalar', scalarType: 'number', optional: false } } } }],
    ['an imported schema', { kind: 'swagger', spec: '{}', path: '/a', method: 'get', status: '200', inferred: { kind: 'object', optional: false, fields: { a: { kind: 'scalar', scalarType: 'number', optional: false } } } }],
  ])('keeps %s, also without a mapping, as in the AI mode (web-038-04)', (_what, source) => {
    const config = { ...EMPTY_DATA_MAPPER_CONFIG, mode: 'ai', source } as unknown as DataMapperConfigDTO;
    const nodes = [agentNode('agent-1'), dmNode('dm-1', config)];
    expect(applyUpstreamFlipOnLoad(nodes, [sourceEdge('agent-1', 'response', 'dm-1')])).toBe(nodes);
  });

  it('repoints upstream when the wired edge moved to a different vertex', () => {
    const upstream: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      source: {
        kind: 'upstream',
        vertexId: 'agent-old',
        outputName: 'response',
        inferred: { kind: 'object', optional: false, fields: {} },
        data: null,
        capturedFromRunId: null,
        capturedAt: null,
      },
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', upstream)];
    const edges = [sourceEdge('agent-1', 'response', 'dm-1')];
    const next = applyUpstreamFlipOnLoad(nodes, edges);
    expect(next).not.toBe(nodes);
    const dm = next.find((n) => n.id === 'dm-1')!;
    const cfg = (dm.data as { config: DataMapperConfigDTO }).config;
    expect(cfg.source).toMatchObject({ kind: 'upstream', vertexId: 'agent-1', outputName: 'response' });
  });

  it('flips multiple unconfigured DataMappers in one pass', () => {
    const nodes = [
      agentNode('agent-1'),
      agentNode('agent-2'),
      dmNode('dm-1'),
      dmNode('dm-2'),
    ];
    const edges = [
      sourceEdge('agent-1', 'response', 'dm-1'),
      sourceEdge('agent-2', 'response', 'dm-2'),
    ];
    const next = applyUpstreamFlipOnLoad(nodes, edges);
    expect(next).not.toBe(nodes);
    const dm1 = next.find((n) => n.id === 'dm-1')!;
    const dm2 = next.find((n) => n.id === 'dm-2')!;
    expect((dm1.data as { config: DataMapperConfigDTO }).config.source).toMatchObject({
      kind: 'upstream',
      vertexId: 'agent-1',
    });
    expect((dm2.data as { config: DataMapperConfigDTO }).config.source).toMatchObject({
      kind: 'upstream',
      vertexId: 'agent-2',
    });
  });

  it('ignores edges targeting a different handle (e.g. config)', () => {
    const nodes = [agentNode('agent-1'), dmNode('dm-1')];
    const edges: Edge[] = [
      { id: 'e', source: 'agent-1', sourceHandle: 'response', target: 'dm-1', targetHandle: 'config' },
    ];
    expect(applyUpstreamFlipOnLoad(nodes, edges)).toBe(nodes);
  });
});
