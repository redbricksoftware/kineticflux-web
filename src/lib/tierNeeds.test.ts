import { describe, it, expect } from 'vitest';
import type { ModelCapabilityDTO } from '@kineticflux/shared-dto/tiers/modelCapability.dto';
import { candidateMeetsNeeds, deriveStaticNeedsForLlmNode } from './tierNeeds';

function cap(partial: Partial<ModelCapabilityDTO>): ModelCapabilityDTO {
  return {
    maxContextTokens: 100000,
    supportsToolCalling: false,
    supportsStructuredOutput: false,
    supportsStreaming: true,
    supportsVision: false,
    ...partial,
  };
}

describe('candidateMeetsNeeds', () => {
  it('is true when no needs are set, regardless of capabilities', () => {
    expect(candidateMeetsNeeds(cap({}), { tools: false, structuredOutput: false })).toBe(true);
  });

  it('is false when tools are needed but unsupported', () => {
    expect(
      candidateMeetsNeeds(cap({ supportsToolCalling: false }), { tools: true, structuredOutput: false }),
    ).toBe(false);
  });

  it('is true when tools are needed and supported', () => {
    expect(
      candidateMeetsNeeds(cap({ supportsToolCalling: true }), { tools: true, structuredOutput: false }),
    ).toBe(true);
  });

  it('is false when structured output is needed but unsupported', () => {
    expect(
      candidateMeetsNeeds(cap({ supportsStructuredOutput: false }), { tools: false, structuredOutput: true }),
    ).toBe(false);
  });

  it('is true when structured output is needed and supported', () => {
    expect(
      candidateMeetsNeeds(cap({ supportsStructuredOutput: true }), { tools: false, structuredOutput: true }),
    ).toBe(true);
  });

  it('requires every needed capability to be supported (both needs, only one met)', () => {
    expect(
      candidateMeetsNeeds(cap({ supportsToolCalling: true, supportsStructuredOutput: false }), {
        tools: true,
        structuredOutput: true,
      }),
    ).toBe(false);
  });
});

const AGENT_MANIFEST = {
  inputs: [
    { name: 'llm', type: 'HANDLE' },
    { name: 'tools', type: 'HANDLE' },
  ],
};

const LLM_EXTRACT_MANIFEST = {
  inputs: [
    { name: 'llm', type: 'HANDLE' },
    { name: 'schema', type: 'JSON_SCHEMA' },
  ],
};

describe('deriveStaticNeedsForLlmNode', () => {
  it('returns no needs when the llm node has no outgoing edges', () => {
    const needs = deriveStaticNeedsForLlmNode('llm-1', [{ id: 'llm-1', data: {} }], [], new Map());
    expect(needs).toEqual({ tools: false, structuredOutput: false });
  });

  it('detects a tools need when the downstream node has an inbound edge into its tools handle', () => {
    const nodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'agent-1', data: { componentId: 'kineticflux.agent' } },
      { id: 'toolset-1', data: { componentId: 'kineticflux.connector_toolset' } },
    ];
    const edges = [
      { source: 'llm-1', target: 'agent-1', targetHandle: 'llm' },
      { source: 'toolset-1', target: 'agent-1', targetHandle: 'tools' },
    ];
    const manifestsById = new Map([['kineticflux.agent', AGENT_MANIFEST]]);

    const needs = deriveStaticNeedsForLlmNode('llm-1', nodes, edges, manifestsById);
    expect(needs).toEqual({ tools: true, structuredOutput: false });
  });

  it('does not report a tools need when the downstream node has a tools handle but nothing is wired into it', () => {
    const nodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'agent-1', data: { componentId: 'kineticflux.agent' } },
    ];
    const edges = [{ source: 'llm-1', target: 'agent-1', targetHandle: 'llm' }];
    const manifestsById = new Map([['kineticflux.agent', AGENT_MANIFEST]]);

    const needs = deriveStaticNeedsForLlmNode('llm-1', nodes, edges, manifestsById);
    expect(needs).toEqual({ tools: false, structuredOutput: false });
  });

  it('detects a structured-output need when the downstream node has a populated JSON_SCHEMA input', () => {
    const nodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'extract-1', data: { componentId: 'kineticflux.llm-extract', schema: { type: 'object', properties: {} } } },
    ];
    const edges = [{ source: 'llm-1', target: 'extract-1', targetHandle: 'llm' }];
    const manifestsById = new Map([['kineticflux.llm-extract', LLM_EXTRACT_MANIFEST]]);

    const needs = deriveStaticNeedsForLlmNode('llm-1', nodes, edges, manifestsById);
    expect(needs).toEqual({ tools: false, structuredOutput: true });
  });

  it('does not report a structured-output need when the JSON_SCHEMA input is empty', () => {
    const nodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'extract-1', data: { componentId: 'kineticflux.llm-extract', schema: {} } },
    ];
    const edges = [{ source: 'llm-1', target: 'extract-1', targetHandle: 'llm' }];
    const manifestsById = new Map([['kineticflux.llm-extract', LLM_EXTRACT_MANIFEST]]);

    const needs = deriveStaticNeedsForLlmNode('llm-1', nodes, edges, manifestsById);
    expect(needs).toEqual({ tools: false, structuredOutput: false });
  });

  it('ignores nodes and edges unrelated to the llm node', () => {
    const nodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'other-llm', data: { componentId: 'kineticflux.llm' } },
      { id: 'agent-1', data: { componentId: 'kineticflux.agent' } },
    ];
    const edges = [
      // Wired from a DIFFERENT llm node — must not count toward llm-1's needs.
      { source: 'other-llm', target: 'agent-1', targetHandle: 'llm' },
      { source: 'some-toolset', target: 'agent-1', targetHandle: 'tools' },
    ];
    const manifestsById = new Map([['kineticflux.agent', AGENT_MANIFEST]]);

    const needs = deriveStaticNeedsForLlmNode('llm-1', nodes, edges, manifestsById);
    expect(needs).toEqual({ tools: false, structuredOutput: false });
  });
});
