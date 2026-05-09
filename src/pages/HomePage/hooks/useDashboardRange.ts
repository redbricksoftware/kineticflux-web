import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

const VALID_RANGES = new Set<string>(Object.values(TimeRangeENUM));

/**
 * URL-synced TimeRangeENUM (`?range=`). Defaults to LAST_24H per spec §2.
 * Invalid values silently fall back to the default — defensive against
 * hand-edited URLs.
 */
export function useDashboardRange(): readonly [TimeRangeENUM, (next: TimeRangeENUM) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('range');
  const range: TimeRangeENUM = raw && VALID_RANGES.has(raw) ? (raw as TimeRangeENUM) : TimeRangeENUM.LAST_24H;

  const setRange = useCallback(
    (next: TimeRangeENUM) => {
      const updated = new URLSearchParams(params);
      updated.set('range', next);
      setParams(updated, { replace: true });
    },
    [params, setParams],
  );

  return [range, setRange] as const;
}
