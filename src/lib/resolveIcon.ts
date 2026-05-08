import * as LucideIcons from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * Resolve a Lucide icon by name string (e.g. "Bot", "KeyRound").
 * Returns null when the name is falsy or does not match a known icon.
 */
export function resolveIcon(name: string | null | undefined): LucideIcon | null {
  if (!name) return null;
  const cmp = (LucideIcons as Record<string, unknown>)[name];
  if (typeof cmp !== 'function') return null;
  return cmp as LucideIcon;
}
