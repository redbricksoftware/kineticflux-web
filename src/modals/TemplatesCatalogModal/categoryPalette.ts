import type { CategoryColorKey } from '@kineticflux/shared-dto/dist/templates/category.entity';

/**
 * Tailwind class map for category badges. The keys MUST stay in sync
 * with CATEGORY_COLOR_KEYS in shared-dto/src/templates/category.entity.ts —
 * both are validated at the API boundary via @IsIn(CATEGORY_COLOR_KEYS).
 */
export const CATEGORY_PALETTE: Record<CategoryColorKey, { bg: string; text: string }> = {
  SLATE:   { bg: 'bg-slate-100',   text: 'text-slate-700' },
  BLUE:    { bg: 'bg-blue-100',    text: 'text-blue-700' },
  INDIGO:  { bg: 'bg-indigo-100',  text: 'text-indigo-700' },
  VIOLET:  { bg: 'bg-violet-100',  text: 'text-violet-700' },
  EMERALD: { bg: 'bg-emerald-100', text: 'text-emerald-700' },
  AMBER:   { bg: 'bg-amber-100',   text: 'text-amber-700' },
  ROSE:    { bg: 'bg-rose-100',    text: 'text-rose-700' },
  STONE:   { bg: 'bg-stone-100',   text: 'text-stone-700' },
};
