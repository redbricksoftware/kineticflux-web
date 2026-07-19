import { useTranslation } from 'react-i18next';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';

// Non-component exports for the run StatusBadge, kept out of the component file
// so it can fast-refresh (react-hooks/react-refresh: only-export-components).

export const STATUS_STYLES: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'bg-amber-100  text-amber-700  dark:bg-amber-900/40  dark:text-amber-300',
  [RunStatusENUM.QUEUED]:    'bg-blue-100   text-blue-700   dark:bg-blue-900/40   dark:text-blue-300',
  [RunStatusENUM.SUCCEEDED]: 'bg-green-100  text-green-700  dark:bg-green-900/40  dark:text-green-300',
  [RunStatusENUM.FAILED]:    'bg-red-100    text-red-700    dark:bg-red-900/40    dark:text-red-300',
  [RunStatusENUM.TIMED_OUT]: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  [RunStatusENUM.CANCELLED]: 'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
};

// Solid, single-hue dot variant of STATUS_STYLES' pill colors — for compact
// per-row/per-entry status indicators (run-history rows, rerun-chain strip)
// where a full two-tone pill doesn't fit. Same color family as STATUS_STYLES
// for every status — this is the ONLY place that family→dot mapping is
// declared; consumers import this instead of hand-rolling their own
// enum→color switch (that drifted twice before this map existed: run-history
// had RUNNING as blue/QUEUED as yellow/CANCELLED as gray, none matching the
// StatusBadge pill's amber/blue/zinc families for those same statuses).
export const STATUS_DOT_CLASS: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'bg-amber-500 animate-pulse',
  [RunStatusENUM.QUEUED]:    'bg-blue-500',
  [RunStatusENUM.SUCCEEDED]: 'bg-green-500',
  [RunStatusENUM.FAILED]:    'bg-red-500',
  [RunStatusENUM.TIMED_OUT]: 'bg-orange-500',
  [RunStatusENUM.CANCELLED]: 'bg-zinc-400',
};

// Single source of truth for enum → i18n key. Both STATUS_STYLES and
// useStatusLabels are derived from this map, so adding a new enum value only
// requires touching STATUS_STYLES (style class) and STATUS_KEY (i18n key) here —
// never three separate object literals (W6 dedupe).
export const STATUS_KEY: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'status.running',
  [RunStatusENUM.QUEUED]:    'status.queued',
  [RunStatusENUM.SUCCEEDED]: 'status.success',
  [RunStatusENUM.FAILED]:    'status.failed',
  [RunStatusENUM.TIMED_OUT]: 'status.timedOut',
  [RunStatusENUM.CANCELLED]: 'status.cancelled',
};

export function useStatusLabels(): Record<RunStatusENUM, string> {
  const { t } = useTranslation('runs');
  // Derive labels by iterating STATUS_KEY so the enum values are declared
  // exactly once — in STATUS_KEY above.
  return Object.fromEntries(
    (Object.keys(STATUS_KEY) as RunStatusENUM[]).map((status) => [
      status,
      t(STATUS_KEY[status]),
    ]),
  ) as Record<RunStatusENUM, string>;
}
