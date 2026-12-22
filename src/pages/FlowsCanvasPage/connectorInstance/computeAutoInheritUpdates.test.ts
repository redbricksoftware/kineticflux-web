import { describe, it, expect } from 'vitest';
import { computeAutoInheritUpdates, targetKey } from './computeAutoInheritUpdates';
import type { ConnectorInstanceTarget } from './connectorInstanceTargets';

function target(
  nodeId: string,
  vendor: string,
  currentInstanceId: string,
  inputName = 'connectorInstanceId',
): ConnectorInstanceTarget {
  return { nodeId, vendor, currentInstanceId, inputName, label: nodeId };
}

const key = (nodeId: string) => targetKey({ nodeId, inputName: 'connectorInstanceId' });

describe('computeAutoInheritUpdates', () => {
  it('treats each connection of a step on its own', () => {
    const { nextSeen } = computeAutoInheritUpdates(new Set(), [target('r', 'openai', 'o1', 'openai')]);
    const { updates } = computeAutoInheritUpdates(nextSeen, [target('q', 'postgres', 'p1'), target('r', 'openai', '', 'openai'), target('r', 'postgres', '', 'postgres')]);
    expect(updates).toEqual([{ nodeId: 'r', inputName: 'postgres', instanceId: 'p1' }]);
  });

  it('does not auto-fill the first-ever connector node (no siblings)', () => {
    const seen = new Set<string>();
    const targets = [target('n1', 's3', '')];
    const { updates, nextSeen } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([]);
    expect(nextSeen.has(key('n1'))).toBe(true);
  });

  it('inherits the sibling consensus for a NEW second connector node', () => {
    // n1 already seen and assigned to 'inst-a'. n2 is new, unassigned.
    const seen = new Set<string>([key('n1')]);
    const targets = [target('n1', 's3', 'inst-a'), target('n2', 's3', '')];
    const { updates, nextSeen } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([
      { nodeId: 'n2', inputName: 'connectorInstanceId', instanceId: 'inst-a' },
    ]);
    expect(nextSeen.has(key('n2'))).toBe(true);
    expect(nextSeen.has(key('n1'))).toBe(true);
  });

  it('does not auto-fill when sibling consensus disagrees', () => {
    // n1 -> inst-a, n2 -> inst-b (both seen). n3 is new, unassigned. Ambiguous.
    const seen = new Set<string>([key('n1'), key('n2')]);
    const targets = [
      target('n1', 's3', 'inst-a'),
      target('n2', 's3', 'inst-b'),
      target('n3', 's3', ''),
    ];
    const { updates, nextSeen } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([]);
    // n3 is now marked seen so we never auto-fill it later either.
    expect(nextSeen.has(key('n3'))).toBe(true);
  });

  it('does not re-fill a node the user cleared after it was seen', () => {
    // n1 assigned, n2 was previously assigned but user cleared it. Both seen.
    // Even though n1 still has consensus, n2 must NOT be re-filled.
    const seen = new Set<string>([key('n1'), key('n2')]);
    const targets = [target('n1', 's3', 'inst-a'), target('n2', 's3', '')];
    const { updates, nextSeen } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([]);
    expect(nextSeen.has(key('n2'))).toBe(true);
  });

  it('respects vendor boundaries (S3 consensus does not affect Slack)', () => {
    const seen = new Set<string>(['s3-1']);
    const targets = [
      target('s3-1', 's3', 'inst-s3'),
      target('slack-1', 'slack', ''),
    ];
    const { updates } = computeAutoInheritUpdates(seen, targets);
    // Slack has only one node and no consensus from siblings -> no auto-fill.
    expect(updates).toEqual([]);
  });

  it('uses the inputName from the new target, not the sibling', () => {
    // Different vendors can use different input names; verify we read each
    // target's own inputName.
    const seen = new Set<string>([key('n1')]);
    const targets = [
      target('n1', 's3', 'inst-a', 'creds'),
      target('n2', 's3', '', 'creds'),
    ];
    const { updates } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([
      { nodeId: 'n2', inputName: 'creds', instanceId: 'inst-a' },
    ]);
  });

  it('skips new targets that already have their own explicit assignment', () => {
    // n2 is new, but already has its own value (user explicitly chose). No-op.
    const seen = new Set<string>([key('n1')]);
    const targets = [
      target('n1', 's3', 'inst-a'),
      target('n2', 's3', 'inst-other'),
    ];
    const { updates } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([]);
  });

  it('blank-vs-assigned consensus: a blank seen sibling does not break consensus for a new node', () => {
    // n1 is assigned, n2 is seen but blank (user cleared it or it was never
    // set). n3 is new and blank. Consensus of ASSIGNED siblings (n1 only) is
    // 'inst-a', so n3 SHOULD be auto-filled — blank siblings are not
    // "assigned to a different instance", they are simply unset.
    const seen = new Set<string>([key('n1'), key('n2')]);
    const targets = [
      target('n1', 's3', 'inst-a'),
      target('n2', 's3', ''),
      target('n3', 's3', ''),
    ];
    const { updates, nextSeen } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([
      { nodeId: 'n3', inputName: 'connectorInstanceId', instanceId: 'inst-a' },
    ]);
    expect(nextSeen.has(key('n3'))).toBe(true);
  });

  it('blank-vs-assigned: when ALL seen siblings are blank, no consensus → no auto-fill', () => {
    // n1 is seen but blank. n2 is new. No assigned sibling → no consensus.
    const seen = new Set<string>([key('n1')]);
    const targets = [
      target('n1', 's3', ''),
      target('n2', 's3', ''),
    ];
    const { updates } = computeAutoInheritUpdates(seen, targets);
    expect(updates).toEqual([]);
  });
});
