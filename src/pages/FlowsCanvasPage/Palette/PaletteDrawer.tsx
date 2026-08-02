import { useMemo, useState, useEffect, useRef, createElement } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentCategoryENUM } from '@kineticflux/shared-dto/enums/index';
import { PaletteItem } from './PaletteItem';
import { CATEGORY_META, DRAWER_SECTIONS } from './categories';
import { groupBySectionRows } from './groupBySectionRows';
import { VendorRow } from './VendorRow';
import { Input, IconButton, CancelButton } from '@/components/ui';

interface Props {
  manifests: ReadonlyArray<ComponentManifestDTO>;
  compatibleIds?: ReadonlySet<string> | null;
  onShowAll?: () => void;
  scrollToCategory?: ComponentCategoryENUM | null;
  onClose: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  /** WEB-XUX-004: keyboard/click equivalent of dragging a tile onto the canvas. */
  onAddComponent?: (componentId: string) => void;
}

/** Resolve which drawer-section key a manifest's category belongs to. */
function resolveSection(category: ComponentCategoryENUM): ComponentCategoryENUM {
  const meta = CATEGORY_META.find((c) => c.key === category);
  return meta?.mergedInto ?? category;
}

export function PaletteDrawer({
  manifests,
  compatibleIds = null,
  onShowAll,
  scrollToCategory,
  onClose,
  searchInputRef,
  onAddComponent,
}: Props) {
  const { t } = useTranslation('canvas');
  const [search, setSearch] = useState('');
  const localInputRef = useRef<HTMLInputElement>(null);
  const inputRef = searchInputRef ?? localInputRef;

  // Per-section collapse state; all expanded by default.
  const [collapsed, setCollapsed] = useState<Partial<Record<ComponentCategoryENUM, boolean>>>({});

  // Track the previous compatibleIds reference for adjust-during-render auto-collapse.
  // Init undefined (not the current value) so the auto-collapse still runs on the
  // first render when the drawer mounts with a compatibility filter already active
  // (drag-from-handle), matching the original [compatibleIds] effect's mount run.
  const [prevCompatibleIds, setPrevCompatibleIds] = useState<typeof compatibleIds | undefined>(
    undefined,
  );
  // Track the previous scrollToCategory for adjust-during-render expand (init
  // undefined so a mount-with-scrollToCategory still expands the target section).
  const [prevScrollToCategory, setPrevScrollToCategory] = useState<
    typeof scrollToCategory | undefined
  >(undefined);

  const toggleSection = (key: ComponentCategoryENUM) => {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Per-section, per-vendor collapse state. Key: `${sectionKey}::${vendor}`. Default: true (collapsed).
  const [collapsedVendors, setCollapsedVendors] = useState<Record<string, boolean>>({});

  const toggleVendor = (sectionKey: ComponentCategoryENUM, vendor: string) => {
    const key = `${sectionKey}::${vendor}`;
    setCollapsedVendors((prev) => ({ ...prev, [key]: !(prev[key] ?? true) }));
  };

  const isVendorCollapsed = (sectionKey: ComponentCategoryENUM, vendor: string): boolean => {
    const key = `${sectionKey}::${vendor}`;
    return collapsedVendors[key] ?? true;
  };

  // Apply palette-hidden filter first, then compatibility filter.
  const compatibilityFiltered = useMemo(() => {
    const visible = manifests.filter((m) => !m.paletteHidden);
    if (compatibleIds === null) return visible;
    return visible.filter((m) => compatibleIds.has(m.componentId));
  }, [manifests, compatibleIds]);

  // Then apply text search.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return compatibilityFiltered;
    return compatibilityFiltered.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q),
    );
  }, [compatibilityFiltered, search]);

  // Group items by resolved drawer section, merging AGENT + LLM under AGENT.
  const grouped = useMemo(() => {
    const map = new Map<ComponentCategoryENUM, ComponentManifestDTO[]>();
    for (const m of filtered) {
      const sectionKey = resolveSection(m.category);
      const arr = map.get(sectionKey) ?? [];
      arr.push(m);
      map.set(sectionKey, arr);
    }
    // Sort alphabetically within each section.
    for (const arr of map.values()) {
      arr.sort((a, b) => a.displayName.localeCompare(b.displayName));
    }
    return map;
  }, [filtered]);

  // Auto-collapse sections with zero compatible items when compatibility filter is active.
  // Adjust-during-render: detect compatibleIds reference change and derive collapsed updates.
  if (compatibleIds !== prevCompatibleIds) {
    setPrevCompatibleIds(compatibleIds);
    if (compatibleIds !== null) {
      const updates: Partial<Record<ComponentCategoryENUM, boolean>> = {};
      for (const section of DRAWER_SECTIONS) {
        const items = grouped.get(section.key);
        if (!items || items.length === 0) {
          updates[section.key] = true;
        }
      }
      if (Object.keys(updates).length > 0) {
        setCollapsed((prev) => ({ ...prev, ...updates }));
      }
    }
  }

  // Expand the targeted section when scrollToCategory changes (adjust-during-render).
  // The DOM scroll is a side-effect that stays in useEffect below.
  if (scrollToCategory !== prevScrollToCategory) {
    setPrevScrollToCategory(scrollToCategory);
    if (scrollToCategory) {
      const sectionKey = resolveSection(scrollToCategory);
      setCollapsed((prev) => ({ ...prev, [sectionKey]: false }));
    }
  }

  // Scroll to the targeted section when scrollToCategory changes.
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!scrollToCategory) return;
    // Resolve in case someone passes LLM (maps to AGENT section).
    const sectionKey = resolveSection(scrollToCategory);
    const el = document.getElementById(`palette-section-${sectionKey}`);
    if (el && scrollAreaRef.current && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scrollToCategory]);

  const hasAnyResults = filtered.length > 0;

  return (
    <div className="w-[280px] border-r border-border bg-card-bg text-fg flex flex-col overflow-hidden">
      {/* Header: search + close button */}
      <div className="relative border-b border-border bg-card-bg sticky top-0 z-10">
        <Input
          ref={inputRef}
          type="search"
          placeholder={t('palette.search.placeholder.short')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-3 py-2 pr-8 text-xs bg-card-bg text-fg outline-none placeholder:text-muted-fg"
        />
        <span className="absolute right-2 top-1/2 -translate-y-1/2">
          <IconButton type="button" aria-label={t('palette.closePalette')} onClick={onClose}>
            <X size={14} />
          </IconButton>
        </span>
      </div>

      {/* Compatibility banner */}
      {compatibleIds !== null && (
        <div className="flex items-center justify-between bg-amber-50 border-b border-amber-100 px-3 py-1.5 text-xs dark:bg-amber-950 dark:border-amber-900">
          <span className="text-muted-fg dark:text-amber-200">{t('palette.compatible')}</span>
          <CancelButton
            type="button"
            onClick={onShowAll}
          >
            {t('palette.showAll')}
          </CancelButton>
        </div>
      )}

      {/* Scrollable section list */}
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto">
        {!hasAnyResults && (
          <p className="px-3 py-4 text-xs text-muted-fg">
            {compatibleIds !== null
              ? t('palette.noCompatible')
              : t('palette.noMatch')}
          </p>
        )}

        {DRAWER_SECTIONS.map((section) => {
          const items = grouped.get(section.key);
          if (!items || items.length === 0) return null;

          const isCollapsed = collapsed[section.key] ?? false;

          return (
            <section key={section.key} id={`palette-section-${section.key}`}>
              {/* Section header */}
              {/* eslint-disable-next-line no-restricted-syntax -- collapse-toggle for a palette section; aria-pressed group-header; no intent toggle variant exists */}
              <button
                type="button"
                onClick={() => toggleSection(section.key)}
                className="flex w-full items-center justify-between px-3 bg-muted border-b border-border h-8"
              >
                <span className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-fg">{t(section.label)}</span>
                  <span className="text-[10px] text-muted-fg font-normal">({items.length})</span>
                </span>
                {createElement(isCollapsed ? ChevronRight : ChevronDown, {
                  size: 14,
                  className: 'text-muted-fg shrink-0',
                })}
              </button>

              {/* Section items */}
              {!isCollapsed && (
                <div className="flex flex-col gap-1 p-2">
                  {groupBySectionRows(items, { flatten: search.trim() !== '' }).map((row) =>
                    row.kind === 'leaf' ? (
                      <PaletteItem key={row.manifest.componentId} manifest={row.manifest} onAdd={onAddComponent} />
                    ) : (
                      <VendorRow
                        key={`${section.key}::${row.vendor}`}
                        vendorDisplayName={row.vendorDisplayName}
                        vendorIcon={row.vendorIcon}
                        items={row.children}
                        collapsed={isVendorCollapsed(section.key, row.vendor)}
                        onToggle={() => toggleVendor(section.key, row.vendor)}
                        onAddComponent={onAddComponent}
                      />
                    ),
                  )}
                </div>
              )}
            </section>
          );
        })}

        {/* Unknown category bucket */}
        <UnknownCategorySection manifests={filtered} onAddComponent={onAddComponent} />
      </div>
    </div>
  );
}

/** Module-level constant — CATEGORY_META is stable, no need to recompute per render. */
const KNOWN_CATEGORY_KEYS = new Set(CATEGORY_META.map((c) => c.key));

/** Renders an "Other" section for manifests whose category isn't in DRAWER_SECTIONS. */
function UnknownCategorySection({
  manifests,
  onAddComponent,
}: {
  manifests: ReadonlyArray<ComponentManifestDTO>;
  onAddComponent?: (componentId: string) => void;
}) {
  const { t } = useTranslation('canvas');
  const [collapsed, setCollapsed] = useState(false);

  const others = useMemo(
    () =>
      manifests
        .filter((m) => !KNOWN_CATEGORY_KEYS.has(m.category))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [manifests],
  );

  if (others.length === 0) return null;

  return (
    <section id="palette-section-other">
      {/* eslint-disable-next-line no-restricted-syntax -- collapse-toggle for a palette section; aria-pressed group-header; no intent toggle variant exists */}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full items-center justify-between px-3 bg-muted border-b border-border h-8"
      >
        <span className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-fg">{t('palette.section.other')}</span>
          <span className="text-[10px] text-muted-fg font-normal">({others.length})</span>
        </span>
        {createElement(collapsed ? ChevronRight : ChevronDown, {
          size: 14,
          className: 'text-muted-fg shrink-0',
        })}
      </button>
      {!collapsed && (
        <div className="flex flex-col gap-1 p-2">
          {others.map((m) => (
            <PaletteItem key={m.componentId} manifest={m} onAdd={onAddComponent} />
          ))}
        </div>
      )}
    </section>
  );
}
