import { describe, it, expect } from 'vitest';
import type { Connection, Node } from '@xyflow/react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { applyUpstreamFlipOnConnect } from './applyUpstreamFlipOnConnect';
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

describe('applyUpstreamFlipOnConnect', () => {
  it('flips source to upstream when edge lands on data-mapper.source', () => {
    const nodes = [agentNode('agent-1'), dmNode('dm-1')];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'dm-1',
      targetHandle: 'source',
    };
    const next = applyUpstreamFlipOnConnect(nodes, conn);
    expect(next).not.toBe(nodes);
    const dm = next.find((n) => n.id === 'dm-1')!;
    const config = (dm.data as { config: DataMapperConfigDTO }).config;
    expect(config.source).toEqual({
      kind: 'upstream',
      vertexId: 'agent-1',
      outputName: 'response',
      inferred: { kind: 'object', optional: false, fields: {} },
      data: null,
      capturedFromRunId: null,
      capturedAt: null,
    });
  });

  it('is a no-op when the target handle is not "source"', () => {
    const nodes = [agentNode('agent-1'), dmNode('dm-1')];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'dm-1',
      targetHandle: 'config',
    };
    expect(applyUpstreamFlipOnConnect(nodes, conn)).toBe(nodes);
  });

  it('is a no-op when the target is not core.data-mapper', () => {
    const nodes = [
      agentNode('agent-1'),
      {
        id: 'other',
        position: { x: 0, y: 0 },
        type: 'COMPONENT_NODE',
        data: { componentId: 'core.http-request', componentVersion: 1 },
      } as Node,
    ];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'other',
      targetHandle: 'source',
    };
    expect(applyUpstreamFlipOnConnect(nodes, conn)).toBe(nodes);
  });

  it('does not overwrite a config that already has authored mappings', () => {
    const authored: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      mappings: [
        { id: 'm1', scope: '$', sourcePath: '$.a', targetPath: '$.b', transforms: [] },
      ],
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', authored)];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'dm-1',
      targetHandle: 'source',
    };
    expect(applyUpstreamFlipOnConnect(nodes, conn)).toBe(nodes);
  });

  it('is a no-op when source is already pointing at the same vertex+output', () => {
    const upstream: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      source: {
        kind: 'upstream',
        vertexId: 'agent-1',
        outputName: 'response',
        inferred: { kind: 'object', optional: false, fields: {} },
        data: null,
        capturedFromRunId: null,
        capturedAt: null,
      },
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', upstream)];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'dm-1',
      targetHandle: 'source',
    };
    expect(applyUpstreamFlipOnConnect(nodes, conn)).toBe(nodes);
  });

  it('switches upstream pointer when source vertex or output changes', () => {
    const upstream: DataMapperConfigDTO = {
      ...EMPTY_DATA_MAPPER_CONFIG,
      source: {
        kind: 'upstream',
        vertexId: 'agent-old',
        outputName: 'response',
        inferred: { kind: 'object', optional: false, fields: { x: { kind: 'scalar', scalarType: 'string', optional: false } } },
        data: { x: 1 },
        capturedFromRunId: 'fr-old',
        capturedAt: '2026-05-01T00:00:00.000Z',
      },
    };
    const nodes = [agentNode('agent-1'), dmNode('dm-1', upstream)];
    const conn: Connection = {
      source: 'agent-1',
      sourceHandle: 'response',
      target: 'dm-1',
      targetHandle: 'source',
    };
    const next = applyUpstreamFlipOnConnect(nodes, conn);
    expect(next).not.toBe(nodes);
    const dm = next.find((n) => n.id === 'dm-1')!;
    const cfg = (dm.data as { config: DataMapperConfigDTO }).config;
    expect(cfg.source).toMatchObject({ kind: 'upstream', vertexId: 'agent-1', outputName: 'response', data: null });
  });
});
