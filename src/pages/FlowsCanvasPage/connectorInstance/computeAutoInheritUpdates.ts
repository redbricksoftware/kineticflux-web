import type { ConnectorInstanceTarget, InstanceAssignment } from './connectorInstanceTargets';

export function targetKey(target: Pick<ConnectorInstanceTarget, 'nodeId' | 'inputName'>): string {
  return JSON.stringify([target.nodeId, target.inputName]);
}

/**
 * Compute connector-instance assignment updates for newly-added targets that
 * should inherit a sibling-consensus assignment.
 *
 * For each vendor whose currently-assigned targets ALL agree on one instance
 * ID, any brand-new target (a target whose key is not yet in `seen`) gets
 * scheduled for that instance. New targets that are already explicitly
 * assigned are left alone.
 *
 * The caller is responsible for updating the seen-set with ALL current target
 * keys (returned as `nextSeen`), even ones that did not get an update. This
 * prevents re-fill on later state changes — e.g. a user intentionally clears
 * an assignment in split mode and we must not auto-restore it.
 *
 * Pure: no React, no DOM, no setState. Easy to unit-test.
 */
export function computeAutoInheritUpdates(
  seen: ReadonlySet<string>,
  instanceTargets: ReadonlyArray<ConnectorInstanceTarget>,
): { updates: InstanceAssignment[]; nextSeen: Set<string> } {
  const nextSeen = new Set<string>(seen);
  const newTargets = instanceTargets.filter((t) => !seen.has(targetKey(t)));
  for (const t of instanceTargets) nextSeen.add(targetKey(t));

  if (newTargets.length === 0) {
    return { updates: [], nextSeen };
  }

  // Per-vendor consensus: only when ALL assigned siblings agree on one ID.
  const byVendor = new Map<string, ConnectorInstanceTarget[]>();
  for (const t of instanceTargets) {
    const arr = byVendor.get(t.vendor) ?? [];
    arr.push(t);
    byVendor.set(t.vendor, arr);
  }

  const consensusByVendor = new Map<string, string>();
  for (const [vendor, targets] of byVendor) {
    const assignedIds = new Set(
      targets
        .map((t) => t.currentInstanceId)
        .filter((id): id is string => !!id),
    );
    if (assignedIds.size === 1) {
      consensusByVendor.set(vendor, [...assignedIds][0]!);
    }
  }

  const updates: InstanceAssignment[] = newTargets
    .filter((t) => !t.currentInstanceId && consensusByVendor.has(t.vendor))
    .map((t) => ({
      nodeId: t.nodeId,
      inputName: t.inputName,
      instanceId: consensusByVendor.get(t.vendor)!,
    }));

  return { updates, nextSeen };
}
