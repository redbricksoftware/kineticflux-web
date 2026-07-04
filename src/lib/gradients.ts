/**
 * Gradient class strings shared between GradientPickerField and TemplateCard.
 * Index matches the string value stored on `template.gradient`.
 *
 * Uses Tailwind v4 `bg-linear-to-*` (v3 used `bg-gradient-to-*`).
 */
export const GRADIENTS: readonly string[] = [
  'bg-linear-to-br from-slate-400 to-slate-600',
  'bg-linear-to-br from-blue-400 to-blue-600',
  'bg-linear-to-br from-indigo-400 to-indigo-600',
  'bg-linear-to-br from-violet-400 to-violet-600',
  'bg-linear-to-br from-emerald-400 to-emerald-600',
  'bg-linear-to-br from-amber-400 to-amber-600',
  'bg-linear-to-br from-rose-400 to-rose-600',
  'bg-linear-to-br from-stone-400 to-stone-600',
  'bg-linear-to-br from-cyan-400 to-blue-500',
  'bg-linear-to-br from-fuchsia-400 to-pink-500',
  'bg-linear-to-br from-teal-400 to-emerald-500',
  'bg-linear-to-br from-orange-400 to-rose-500',
];

const FALLBACK_GRADIENT = GRADIENTS[0] as string;

/** Resolve a gradient index string (e.g. "2") to a Tailwind class string. */
export function resolveGradient(index: string | null | undefined): string {
  if (index == null) return FALLBACK_GRADIENT;
  const i = parseInt(index, 10);
  return GRADIENTS[Number.isNaN(i) ? 0 : i % GRADIENTS.length] ?? FALLBACK_GRADIENT;
}
