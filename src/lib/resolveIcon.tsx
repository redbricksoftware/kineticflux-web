import { forwardRef } from 'react';
import { DynamicIcon, iconNames } from 'lucide-react/dynamic';
import type { IconName } from 'lucide-react/dynamic';
import type { LucideIcon, LucideProps } from 'lucide-react';

/**
 * Lucide's canonical kebab-case icon-name space (e.g. "file-text", "bot"),
 * used as the membership check below.
 */
const KNOWN_ICON_NAMES: ReadonlySet<string> = new Set(iconNames);

/**
 * Convert an icon name in any of the app's observed conventions —
 * PascalCase ("FileText"), already-kebab ("git-branch"), or a bare lowercase
 * word ("table") — to lucide's kebab-case identifier ("file-text",
 * "git-branch", "table").
 */
function toKebabCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-zA-Z])([0-9])/g, '$1-$2')
    .replace(/([0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

// One stable component per resolved icon name, so repeated resolveIcon(name)
// calls (e.g. on every render of a list item) return the same component
// identity rather than a fresh forwardRef wrapper each time — a fresh
// identity would make React unmount/remount the icon (and re-run its
// DynamicIcon load effect) on every parent render.
const iconComponentCache = new Map<string, LucideIcon>();

/**
 * Resolve a Lucide icon by name string (e.g. "Bot", "KeyRound", "git-branch").
 * Returns null when the name is falsy or does not match a known icon.
 *
 * Loads only the requested icon's module on demand via lucide-react's
 * `DynamicIcon` (`lucide-react/dynamic`) instead of eagerly importing the
 * whole icon set. The prior implementation did `import * as LucideIcons from
 * 'lucide-react'` and looked names up via a runtime-dynamic `icons[name]`,
 * which forced Rollup/Vite to retain and ship the entire ~5k-icon module in
 * the eager bundle because the lookup key couldn't be statically analyzed
 * (WEB-PERF-001) — the same pattern already removed from
 * `IconPickerField.tsx` in favor of a small fixed `ICON_MAP` there. This
 * module can't use a fixed map because callers here resolve names driven by
 * server data (component/vendor manifests, templates, categories), not a
 * small author-picked set.
 *
 * SECURITY: icon names may be server- or attacker-controlled (component
 * manifest metadata, template cards). Validate via `Set#has` against
 * lucide's own canonical icon-name list rather than a bracket/property
 * lookup on a module object — `Set#has` never traverses the prototype
 * chain, so inputs like "constructor" or "__proto__" are simply absent from
 * the set (no special-casing needed, unlike the old object-property lookup).
 */
export function resolveIcon(name: string | null | undefined): LucideIcon | null {
  if (!name) return null;

  const kebabName = toKebabCase(name);
  if (!KNOWN_ICON_NAMES.has(kebabName)) return null;

  const cached = iconComponentCache.get(kebabName);
  if (cached) return cached;

  const iconName = kebabName as IconName;
  // Spread must precede the explicit `name`/`ref` attributes: TS widens a
  // literal-union-typed attribute to its base type when it appears before a
  // spread in the same JSX element, which would otherwise reject `iconName`
  // (typed `IconName`) here.
  const ResolvedIcon: LucideIcon = forwardRef<SVGSVGElement, Omit<LucideProps, 'ref'>>(
    (props, ref) => <DynamicIcon {...props} name={iconName} ref={ref} />,
  );
  ResolvedIcon.displayName = `ResolvedIcon(${kebabName})`;

  iconComponentCache.set(kebabName, ResolvedIcon);
  return ResolvedIcon;
}
