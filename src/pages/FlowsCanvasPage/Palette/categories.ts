import { Zap, Plug2, Bot, GitBranch, FileOutput } from 'lucide-react';
import { ComponentCategoryENUM } from '@kineticflux/shared-dto/enums/index';
import type { LucideIcon } from 'lucide-react';

export interface CategoryMeta {
  key: ComponentCategoryENUM;
  /**
   * WEB-QUAL-008: an i18n key in the 'canvas' namespace, NOT literal display
   * text — every consumer (PaletteDrawer's section header, PaletteRail's
   * aria-label) MUST call `t(label)` rather than rendering it verbatim.
   */
  label: string;
  icon: LucideIcon;
  /** Rail display order (0 = top) */
  order: number;
  /** When set, this category's items are merged into the target category's drawer section. */
  mergedInto?: ComponentCategoryENUM;
}

/**
 * AGENT and LLM both map to the "AI" section in the drawer.
 * LLM has mergedInto = AGENT so the drawer groups them under the AGENT bucket.
 * The rail shows a single "AI" icon for AGENT (LLM is skipped on the rail).
 *
 * Order top-to-bottom on rail: Triggers → Connectors → AI → Logic → I/O
 * (DATA enum value does not exist in shared-dto; omitted.)
 */
export const CATEGORY_META: ReadonlyArray<CategoryMeta> = [
  { key: ComponentCategoryENUM.TRIGGER,      label: 'palette.category.trigger',   icon: Zap,        order: 0 },
  { key: ComponentCategoryENUM.CONNECTOR,    label: 'palette.category.connector', icon: Plug2,      order: 1 },
  { key: ComponentCategoryENUM.AGENT,        label: 'palette.category.ai',        icon: Bot,        order: 2 },
  { key: ComponentCategoryENUM.LLM,          label: 'palette.category.ai',        icon: Bot,        order: 2, mergedInto: ComponentCategoryENUM.AGENT },
  { key: ComponentCategoryENUM.LOGIC,        label: 'palette.category.logic',     icon: GitBranch,  order: 3 },
  { key: ComponentCategoryENUM.INPUT_OUTPUT, label: 'palette.category.io',        icon: FileOutput, order: 4 },
];

/** Categories that appear as individual buttons on the rail (no duplicates for merged categories). */
export const RAIL_CATEGORIES: ReadonlyArray<CategoryMeta> = CATEGORY_META.filter(
  (c) => c.mergedInto === undefined,
);

/** Drawer sections after merging (same as RAIL_CATEGORIES, in rail order). */
export const DRAWER_SECTIONS: ReadonlyArray<CategoryMeta> = RAIL_CATEGORIES;
