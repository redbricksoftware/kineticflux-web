import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListFlows } from '@/api/flows/useListFlows';
import { TemplatesCatalogModal } from '@/modals/TemplatesCatalogModal';
import { useFlowFilters } from './useFlowFilters';
import { FlowRow } from './FlowRow';

// ── Component ─────────────────────────────────────────────────────────────────

export function FlowsListPage() {
  const orgId = useActiveOrgId() ?? '';
  const hasPermission = useAuthStore((s) => s.hasPermission);

  const canEdit = hasPermission(orgId, PermissionENUM.FLOW_EDIT);

  const { data, isLoading, error } = useListFlows(orgId);
  const { search, setSearch, showDisabled, setShowDisabled, filtered } = useFlowFilters(data);

  const [catalogOpen, setCatalogOpen] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();
  const newParam = searchParams.get('new');
  useEffect(() => {
    if (newParam !== '1') return;
    if (canEdit) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCatalogOpen(true);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('new');
        return next;
      },
      { replace: true },
    );
  }, [newParam, canEdit, setSearchParams]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Flows</h1>
        {canEdit && (
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            + New Flow
          </button>
        )}
      </div>

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input
          type="search"
          aria-label="Search flows"
          placeholder="Search flows…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showDisabled}
            onChange={(e) => setShowDisabled(e.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          Show disabled
        </label>
      </div>

      {/* Body */}
      {isLoading && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      {!isLoading && error && (
        <div role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-900">
          Failed to load flows.
        </div>
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {canEdit
            ? "No flows yet — click '+ New Flow' to create your first one."
            : 'No flows yet.'}
        </p>
      )}

      {!isLoading && !error && filtered.length > 0 && (
        <div className="flex flex-col gap-2">
          {filtered.map((row) => (
            <FlowRow key={row.flowId} row={row} canEdit={canEdit} />
          ))}
        </div>
      )}

      {/* Catalog modal: blank flow OR clone-from-template */}
      <TemplatesCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
      />
    </div>
  );
}
