import { useMemo, useState } from 'react';
import type { FlowRowDTO } from '@kineticflux/shared-dto/dist/runs/flow.entity';

interface UseFlowFiltersReturn {
  search: string;
  setSearch: (s: string) => void;
  showDisabled: boolean;
  setShowDisabled: (b: boolean) => void;
  filtered: FlowRowDTO[];
}

export function useFlowFilters(rows: FlowRowDTO[] | undefined): UseFlowFiltersReturn {
  const [search, setSearch] = useState('');
  const [showDisabled, setShowDisabled] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      if (!showDisabled && !r.isActive) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, search, showDisabled]);

  return { search, setSearch, showDisabled, setShowDisabled, filtered };
}
