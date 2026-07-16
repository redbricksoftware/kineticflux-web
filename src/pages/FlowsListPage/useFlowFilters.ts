import { useMemo, useState } from 'react';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';

interface UseFlowFiltersReturn {
  search: string;
  setSearch: (s: string) => void;
  showDisabled: boolean;
  setShowDisabled: (b: boolean) => void;
  driftOnly: boolean;
  setDriftOnly: (b: boolean) => void;
  filtered: FlowRowDTO[];
}

/**
 * @param driftedFlowIds flowIds counted as "needs update" (breaking + updates).
 *   When `driftOnly` is on, only these rows survive.
 */
export function useFlowFilters(rows: FlowRowDTO[] | undefined, driftedFlowIds?: Set<string>): UseFlowFiltersReturn {
  const [search, setSearch] = useState('');
  const [showDisabled, setShowDisabled] = useState(false);
  const [driftOnly, setDriftOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      if (!showDisabled && !r.isActive) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      if (driftOnly && !driftedFlowIds?.has(r.flowId)) return false;
      return true;
    });
  }, [rows, search, showDisabled, driftOnly, driftedFlowIds]);

  return { search, setSearch, showDisabled, setShowDisabled, driftOnly, setDriftOnly, filtered };
}
