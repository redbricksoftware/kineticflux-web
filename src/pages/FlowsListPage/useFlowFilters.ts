import { useMemo, useState } from 'react';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';

interface UseFlowFiltersReturn {
  search: string;
  setSearch: (s: string) => void;
  showDisabled: boolean;
  setShowDisabled: (b: boolean) => void;
  driftOnly: boolean;
  setDriftOnly: (b: boolean) => void;
  connectorVendor: string;
  setConnectorVendor: (v: string) => void;
  filtered: FlowRowDTO[];
}

/**
 * @param driftedFlowIds flowIds counted as "needs update" (breaking + updates).
 *   When `driftOnly` is on, only these rows survive.
 * @param initialConnectorVendor seeds the connector filter (WEB-BUG-021 dashboard
 *   deep-link `/flows?connector=<vendor>`). `componentId` is `${vendor}.${name}`
 *   (flow-JSON-stable — see components/component.dto.ts), so matching
 *   `FlowRowDTO.componentIds` against `${vendor}.` is derivable client-side with
 *   no backend/data-model change.
 */
export function useFlowFilters(
  rows: FlowRowDTO[] | undefined,
  driftedFlowIds?: Set<string>,
  initialConnectorVendor?: string,
): UseFlowFiltersReturn {
  const [search, setSearch] = useState('');
  const [showDisabled, setShowDisabled] = useState(false);
  const [driftOnly, setDriftOnly] = useState(false);
  const [connectorVendor, setConnectorVendor] = useState(initialConnectorVendor ?? '');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? []).filter((r) => {
      if (!showDisabled && !r.isActive) return false;
      if (q && !r.name.toLowerCase().includes(q)) return false;
      if (driftOnly && !driftedFlowIds?.has(r.flowId)) return false;
      if (connectorVendor && !r.componentIds.some((id) => id.startsWith(`${connectorVendor}.`))) return false;
      return true;
    });
  }, [rows, search, showDisabled, driftOnly, driftedFlowIds, connectorVendor]);

  return {
    search,
    setSearch,
    showDisabled,
    setShowDisabled,
    driftOnly,
    setDriftOnly,
    connectorVendor,
    setConnectorVendor,
    filtered,
  };
}
