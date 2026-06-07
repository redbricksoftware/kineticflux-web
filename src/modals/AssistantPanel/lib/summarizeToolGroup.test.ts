import { describe, it, expect } from 'vitest';
import { AssistToolNameENUM } from '../../../api/assist/types';
import { summarizeToolGroup, type ToolPairForSummary } from './summarizeToolGroup';

function ok(toolName: AssistToolNameENUM, result: unknown = {}): ToolPairForSummary {
  return { toolName, hasResult: true, isFailed: false, result };
}
function failed(toolName: AssistToolNameENUM): ToolPairForSummary {
  return { toolName, hasResult: true, isFailed: true, result: { error: { code: 'X', message: 'x' } } };
}
function pending(toolName: AssistToolNameENUM): ToolPairForSummary {
  return { toolName, hasResult: false, isFailed: false, result: undefined };
}

describe('summarizeToolGroup', () => {
  it('counts repeated graph mutations into one clause each', () => {
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.ADD_NODE, { vertexId: 'a' }),
        ok(AssistToolNameENUM.ADD_NODE, { vertexId: 'b' }),
        ok(AssistToolNameENUM.SET_FIELD_VALUE, { applied: true }),
      ]),
    ).toEqual([
      { key: 'addedNodes', count: 2, vars: undefined },
      { key: 'setFields', count: 1, vars: undefined },
    ]);
  });

  it('maps each graph-mutation tool to its clause key', () => {
    expect(summarizeToolGroup([ok(AssistToolNameENUM.ADD_EDGE, { edgeId: 'e' })])[0]!.key).toBe('addedConnections');
    expect(
      summarizeToolGroup([ok(AssistToolNameENUM.APPLY_TEMPLATE, { appliedVertexCount: 3, appliedEdgeCount: 2 })])[0]!.key,
    ).toBe('appliedTemplates');
    expect(summarizeToolGroup([ok(AssistToolNameENUM.ADD_TRIGGER, { vertexId: 't' })])[0]!.key).toBe('addedTriggers');
  });

  it('sums propose_flow_fix result.applied and skips when zero', () => {
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.PROPOSE_FLOW_FIX, { applied: 2 }),
        ok(AssistToolNameENUM.PROPOSE_FLOW_FIX, { applied: 1 }),
      ]),
    ).toEqual([{ key: 'appliedFixes', count: 3, vars: undefined }]);
    expect(summarizeToolGroup([ok(AssistToolNameENUM.PROPOSE_FLOW_FIX, { applied: 0 })])).toEqual([]);
  });

  it('renders publish with version, generic when version absent', () => {
    expect(summarizeToolGroup([ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 4 })])).toEqual([
      { key: 'published', count: 1, vars: { version: 4 } },
    ]);
    expect(summarizeToolGroup([ok(AssistToolNameENUM.PUBLISH_FLOW, {})])).toEqual([
      { key: 'publishedGeneric', count: 1, vars: {} },
    ]);
  });

  it('keeps the highest version across multiple publishes, and never downgrades a known version', () => {
    // out-of-order: higher version reported after a lower one still wins
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 5 }),
        ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 3 }),
      ]),
    ).toEqual([{ key: 'published', count: 1, vars: { version: 5 } }]);
    // a later versionless publish must not downgrade a known version to generic
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 7 }),
        ok(AssistToolNameENUM.PUBLISH_FLOW, {}),
      ]),
    ).toEqual([{ key: 'published', count: 1, vars: { version: 7 } }]);
    // generic first, then a real version upgrades it
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.PUBLISH_FLOW, {}),
        ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 2 }),
      ]),
    ).toEqual([{ key: 'published', count: 1, vars: { version: 2 } }]);
  });

  it('maps run-control tools', () => {
    expect(summarizeToolGroup([ok(AssistToolNameENUM.RUN_FLOW)])[0]!.key).toBe('ranFlow');
    expect(summarizeToolGroup([ok(AssistToolNameENUM.RERUN_RUN)])[0]!.key).toBe('reranFlow');
    expect(summarizeToolGroup([ok(AssistToolNameENUM.CANCEL_RUN)])[0]!.key).toBe('cancelledRun');
  });

  it('failed pairs feed only the failed clause, never a verb clause', () => {
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.ADD_NODE, { vertexId: 'a' }),
        failed(AssistToolNameENUM.SET_FIELD_VALUE),
      ]),
    ).toEqual([
      { key: 'addedNodes', count: 1, vars: undefined },
      { key: 'failed', count: 1, vars: undefined },
    ]);
  });

  it('counts a failed read into failed', () => {
    expect(summarizeToolGroup([failed(AssistToolNameENUM.GET_RUN_ERROR)])).toEqual([
      { key: 'failed', count: 1, vars: undefined },
    ]);
  });

  it('returns [] for read-only-only turns', () => {
    expect(
      summarizeToolGroup([
        ok(AssistToolNameENUM.LIST_TRIGGERS, { triggers: [] }),
        ok(AssistToolNameENUM.GET_RUN_STATUS, { status: 'OK' }),
      ]),
    ).toEqual([]);
  });

  it('returns [] while all pairs are pending', () => {
    expect(summarizeToolGroup([pending(AssistToolNameENUM.ADD_NODE)])).toEqual([]);
  });

  it('emits clauses in canonical order regardless of call order', () => {
    const f = summarizeToolGroup([
      ok(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 4 }),
      ok(AssistToolNameENUM.SET_FIELD_VALUE, { applied: true }),
      ok(AssistToolNameENUM.ADD_NODE, { vertexId: 'a' }),
      failed(AssistToolNameENUM.ADD_EDGE),
    ]);
    expect(f.map((x) => x.key)).toEqual(['addedNodes', 'setFields', 'published', 'failed']);
  });
});
