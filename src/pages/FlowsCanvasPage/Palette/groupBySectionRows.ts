import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';

export type PaletteRow =
  | { kind: 'leaf'; manifest: ComponentManifestDTO }
  | {
      kind: 'vendor';
      vendor: string;
      vendorDisplayName: string;
      vendorIcon: string;
      children: ComponentManifestDTO[];
    };

interface Options {
  /** When true, every manifest emits as a `leaf` regardless of vendor. Used by the
   *  drawer when a non-empty search is active so matches render as a flat list. */
  flatten?: boolean;
}

export function groupBySectionRows(
  items: ReadonlyArray<ComponentManifestDTO>,
  options: Options = {},
): PaletteRow[] {
  if (options.flatten) {
    return [...items]
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .map((manifest) => ({ kind: 'leaf' as const, manifest }));
  }

  const byVendor = new Map<string, ComponentManifestDTO[]>();
  const ungrouped: ComponentManifestDTO[] = [];
  for (const m of items) {
    if (!m.vendorDisplayName || !m.vendorIcon) {
      ungrouped.push(m);
      continue;
    }
    const bucket = byVendor.get(m.vendor) ?? [];
    bucket.push(m);
    byVendor.set(m.vendor, bucket);
  }

  const rows: PaletteRow[] = [];
  for (const [vendor, bucket] of byVendor) {
    if (bucket.length >= 2) {
      const first = bucket[0]!;
      const sortedChildren = [...bucket].sort((a, b) => a.displayName.localeCompare(b.displayName));
      rows.push({
        kind: 'vendor',
        vendor,
        vendorDisplayName: first.vendorDisplayName!,
        vendorIcon: first.vendorIcon!,
        children: sortedChildren,
      });
    } else {
      rows.push({ kind: 'leaf', manifest: bucket[0]! });
    }
  }
  for (const m of ungrouped) {
    rows.push({ kind: 'leaf', manifest: m });
  }

  rows.sort((a, b) => {
    const labelA = a.kind === 'vendor' ? a.vendorDisplayName : a.manifest.displayName;
    const labelB = b.kind === 'vendor' ? b.vendorDisplayName : b.manifest.displayName;
    return labelA.localeCompare(labelB);
  });
  return rows;
}
