import { useMemo, useState } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentCategoryENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { PaletteItem } from './PaletteItem';

const CATEGORY_ORDER: ReadonlyArray<{ key: ComponentCategoryENUM; label: string }> = [
  { key: ComponentCategoryENUM.TRIGGER,      label: 'Trigger' },
  { key: ComponentCategoryENUM.CONNECTOR,    label: 'Connector' },
  { key: ComponentCategoryENUM.AGENT,        label: 'Agent' },
  { key: ComponentCategoryENUM.LLM,          label: 'LLM' },
  { key: ComponentCategoryENUM.LOGIC,        label: 'Logic' },
  { key: ComponentCategoryENUM.INPUT_OUTPUT, label: 'Input/Output' },
];

interface Props {
  manifests: ReadonlyArray<ComponentManifestDTO>;
}

export function PaletteDrawer({ manifests }: Props) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return manifests;
    return manifests.filter((m) =>
      m.displayName.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q),
    );
  }, [manifests, search]);

  const grouped = useMemo(() => {
    const map = new Map<ComponentCategoryENUM, ComponentManifestDTO[]>();
    for (const m of filtered) {
      const arr = map.get(m.category) ?? [];
      arr.push(m);
      map.set(m.category, arr);
    }
    for (const [, arr] of map) arr.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return map;
  }, [filtered]);

  return (
    <div className="w-60 border-r border-zinc-200 bg-white p-2 flex flex-col gap-2">
      <input
        type="search"
        placeholder="Search components…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        autoFocus
        className="w-full rounded border border-zinc-200 px-2 py-1 text-xs"
      />
      <div className="flex flex-col gap-3 overflow-y-auto">
        {CATEGORY_ORDER.map(({ key, label }) => {
          const items = grouped.get(key);
          if (!items || items.length === 0) return null;
          return (
            <section key={key} className="flex flex-col gap-1">
              <h4 className="text-[10px] font-semibold uppercase text-zinc-500">{label}</h4>
              {items.map((m) => <PaletteItem key={m.componentId} manifest={m} />)}
            </section>
          );
        })}
      </div>
    </div>
  );
}
