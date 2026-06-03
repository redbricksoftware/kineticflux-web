import * as LucideIcons from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const icons = LucideIcons as Record<string, unknown>;

/**
 * Resolve a Lucide icon by name string (e.g. "Bot", "KeyRound").
 * Returns null when the name is falsy or does not match a known icon.
 *
 * SECURITY: icon names may be server- or attacker-controlled (component
 * manifest metadata, template cards). A bare `icons[name]` + `typeof` check
 * passes for inherited Object.prototype members — `name="constructor"` returns
 * the Object constructor (a function) and `name="__proto__"` returns the
 * prototype (an object), both of which would slip past a `typeof` gate and
 * render junk. We therefore only accept OWN properties of the icon module.
 */
export function resolveIcon(name: string | null | undefined): LucideIcon | null {
  if (!name) return null;
  // Reject anything that isn't an own property of the module (drops inherited
  // members like constructor / __proto__ / hasOwnProperty / toString).
  if (!Object.prototype.hasOwnProperty.call(icons, name)) return null;
  const cmp = icons[name];
  // Lucide icons are React.forwardRef objects, not raw functions, so accept both.
  if (cmp == null || (typeof cmp !== 'function' && typeof cmp !== 'object')) return null;
  return cmp as LucideIcon;
}
