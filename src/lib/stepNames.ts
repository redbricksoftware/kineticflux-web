import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';

type Step = { id: string; data?: unknown };

export function shortId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

/**
 * What to call the steps of a flow in a message: as the canvas does. Of several with the
 * same name each also gets the start of its id. Without a name only that is left.
 */
export function stepNames(steps: readonly Step[], manifests: readonly ComponentManifestDTO[] = []): (id: string) => string {
  const displayNames = new Map(manifests.map((m) => [m.componentId, m.displayName]));
  const names = new Map(
    steps.map(({ id, data }) => {
      const { label, componentId } = (data ?? {}) as { label?: unknown; componentId?: unknown };
      const displayName = typeof componentId === 'string' ? displayNames.get(componentId) : undefined;
      return [id, (typeof label === 'string' && label.trim()) || displayName] as const;
    }),
  );
  return (id) => {
    const name = names.get(id);
    if (!name) return shortId(id);
    return [...names.values()].filter((n) => n === name).length > 1 ? `${name} (${shortId(id)})` : name;
  };
}
