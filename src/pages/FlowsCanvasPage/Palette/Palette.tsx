import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Node } from '@xyflow/react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentCategoryENUM } from '@kineticflux/shared-dto/enums/index';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useComponentManifests } from './useComponentManifests';
import { translateManifest } from './useTranslatedManifests';
import { PaletteRail } from './PaletteRail';
import { PaletteDrawer } from './PaletteDrawer';
import { computeCompatibleComponentIds } from './compatibility';
import { CATEGORY_META, RAIL_CATEGORIES } from './categories';

// Stable reference for the no-selection case. Used as the `selectedNodes` default
// instead of an inline `= []`, which would mint a fresh array every render and make
// the render-time `selectedNodes !== prevSelectedNodes` sentinel (below) always true —
// an infinite re-render loop whenever the prop is omitted. See
// feedback_adjust-state-during-render-sentinel-init.
const EMPTY_SELECTED_NODES: ReadonlyArray<Node> = [];

interface Props {
  selectedNodes?: ReadonlyArray<Node>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  authPanelOpen?: boolean;
  onToggleAuth?: () => void;
  authSectionsPresent?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function Palette({
  selectedNodes = EMPTY_SELECTED_NODES,
  manifestsById,
  authPanelOpen = false,
  onToggleAuth,
  authSectionsPresent = false,
  isOpen: isOpenProp,
  onOpenChange,
}: Props) {
  const isControlled = isOpenProp !== undefined;
  const [isOpenInternal, setIsOpenInternal] = useState(false);
  const isOpen = isControlled ? isOpenProp : isOpenInternal;
  const setIsOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setIsOpenInternal(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const [manualOverride, setManualOverride] = useState(false);
  const [activeCategory, setActiveCategory] = useState<ComponentCategoryENUM | null>(null);
  const [scrollTarget, setScrollTarget] = useState<ComponentCategoryENUM | null>(null);

  // Track previous isOpen to detect the closed transition (adjust-during-render).
  const [wasOpen, setWasOpen] = useState(isOpen);
  // Track previous selectedNodes reference to detect selection changes (adjust-during-render).
  const [prevSelectedNodes, setPrevSelectedNodes] = useState(selectedNodes);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const orgId = useActiveOrgId() ?? '';
  const { data: manifests } = useComponentManifests(orgId);
  const { t } = useTranslation('components');
  const translatedManifests = useMemo(
    () => (manifests ?? []).map((m) => translateManifest(m, t)),
    [manifests, t],
  );

  // Reset manual override whenever the underlying selection changes (adjust-during-render).
  if (selectedNodes !== prevSelectedNodes) {
    setPrevSelectedNodes(selectedNodes);
    setManualOverride(false);
  }

  const fallbackManifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );
  const effectiveManifestsById = manifestsById ?? fallbackManifestsById;

  const compatibleIds = useMemo(() => {
    if (manualOverride) return null;
    return computeCompatibleComponentIds(selectedNodes, effectiveManifestsById);
  }, [manualOverride, selectedNodes, effectiveManifestsById]);

  /** Categories that have at least one manifest. */
  const emptyCategoryKeys = useMemo((): ReadonlySet<ComponentCategoryENUM> => {
    const manifestList = manifests ?? [];
    const present = new Set(manifestList.map((m) => {
      // Resolve merged categories (LLM → AGENT).
      const meta = CATEGORY_META.find((c) => c.key === m.category);
      return meta?.mergedInto ?? m.category;
    }));
    const empty = new Set<ComponentCategoryENUM>();
    for (const cat of RAIL_CATEGORIES) {
      if (!present.has(cat.key)) empty.add(cat.key);
    }
    return empty;
  }, [manifests]);

  const handleCategoryClick = useCallback((key: ComponentCategoryENUM) => {
    setActiveCategory(key);
    setScrollTarget(key);
    setIsOpen(true);
  }, [setIsOpen]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setActiveCategory(null);
  }, [setIsOpen]);

  // If parent flips isOpen false externally (e.g. user opened auth panel),
  // reset the active category so a later `/` reopen doesn't replay it.
  // Adjust-during-render: track the previous isOpen value and reset
  // activeCategory synchronously in render when the palette transitions to closed.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setActiveCategory(null);
  }

  // Reset scrollTarget after it has been consumed by PaletteDrawer.
  useEffect(() => {
    if (scrollTarget !== null) {
      const id = requestAnimationFrame(() => setScrollTarget(null));
      return () => cancelAnimationFrame(id);
    }
  }, [scrollTarget]);

  // Keyboard shortcuts: `/` to open + focus search; `Esc` to close.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTyping =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable;

      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        setIsOpen(true);
        // Focus the search input after the drawer has mounted.
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }

      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose, setIsOpen]);

  return (
    <div className="flex h-full">
      <PaletteRail
        activeCategoryKey={activeCategory}
        emptyCategoryKeys={emptyCategoryKeys}
        onCategoryClick={handleCategoryClick}
        authPanelOpen={authPanelOpen}
        onToggleAuth={onToggleAuth}
        authSectionsPresent={authSectionsPresent}
      />
      {isOpen && (
        <PaletteDrawer
          manifests={translatedManifests}
          compatibleIds={compatibleIds}
          onShowAll={() => setManualOverride(true)}
          scrollToCategory={scrollTarget}
          onClose={handleClose}
          searchInputRef={searchInputRef}
        />
      )}
    </div>
  );
}
