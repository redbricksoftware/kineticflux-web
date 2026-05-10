import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Pencil } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { usePatchTemplate } from '@/api/templates/usePatchTemplate';
import { useArchiveTemplate } from '@/api/templates/useArchiveTemplate';
import { useUnarchiveTemplate } from '@/api/templates/useUnarchiveTemplate';
import { useDeleteTemplate } from '@/api/templates/useDeleteTemplate';
import { useListCategories } from '@/api/categories/useListCategories';
import { useAlertStore } from '@/stores/alertStore';
import { TemplateScopeENUM } from '@/api/templates/types';
import type { TemplateRowDTO, PatchTemplateDTO } from '@/api/templates/types';
import type { AxiosError } from 'axios';
import type { HardDeleteConflictDTO } from '@/api/templates/types';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';
import { EditTemplateDialog } from './EditTemplateDialog';

type ScopeFilter = 'ALL' | 'PLATFORM' | 'ORG';

function CategoryChip({ name, icon, color }: { name: string; icon: string; color: string }) {
  const palette = CATEGORY_PALETTE[color as keyof typeof CATEGORY_PALETTE] ?? {
    bg: 'bg-slate-100',
    text: 'text-slate-700',
  };
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${palette.bg} ${palette.text}`}>
      {icon} {name}
    </span>
  );
}

export function TemplatesAdminPage() {
  const push = useAlertStore((s) => s.push);

  // Server-side: always fetch all templates including archived
  const listQuery = useListTemplates({ scope: 'ALL', includeArchived: true });
  const categoriesQuery = useListCategories();

  const patch = usePatchTemplate();
  const archive = useArchiveTemplate();
  const unarchive = useUnarchiveTemplate();
  const deleteMutation = useDeleteTemplate();

  // Client-side filters
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [showArchived, setShowArchived] = useState(true);
  const [nameSearch, setNameSearch] = useState('');

  const [editing, setEditing] = useState<TemplateRowDTO | null>(null);

  const visible = useMemo(() => {
    const rows = listQuery.data ?? [];
    return rows.filter((r) => {
      if (scopeFilter !== 'ALL' && r.scope !== scopeFilter) return false;
      if (!showArchived && r.archivedAt !== null) return false;
      if (categoryFilter && !r.categories.some((c) => c.categoryId === categoryFilter)) return false;
      if (nameSearch && !r.name.toLowerCase().includes(nameSearch.toLowerCase())) return false;
      return true;
    });
  }, [listQuery.data, scopeFilter, showArchived, categoryFilter, nameSearch]);

  const handleSave = async (templateId: string, body: PatchTemplateDTO) => {
    await patch.mutateAsync({ templateId, body });
    setEditing(null);
    push({ variant: 'success', title: 'Template saved.' });
  };

  const handleArchiveToggle = async (row: TemplateRowDTO) => {
    if (row.archivedAt) {
      await unarchive.mutateAsync(row.templateId);
      push({ variant: 'success', title: `"${row.name}" unarchived.` });
    } else {
      await archive.mutateAsync(row.templateId);
      push({ variant: 'success', title: `"${row.name}" archived.` });
    }
  };

  const handleDelete = async (row: TemplateRowDTO) => {
    const confirmed = window.confirm(
      `Hard-delete "${row.name}"? This cannot be undone.`,
    );
    if (!confirmed) return;
    try {
      await deleteMutation.mutateAsync(row.templateId);
      push({ variant: 'success', title: `"${row.name}" deleted.` });
    } catch (err) {
      const axiosErr = err as AxiosError<HardDeleteConflictDTO>;
      const ids = axiosErr.response?.data?.referencingFlowIds;
      if (axiosErr.response?.status === 409 && ids && ids.length > 0) {
        push({
          variant: 'error',
          title: `Cannot delete — flows still reference this template`,
          description: ids.join(', '),
          ttl: 8000,
        });
      } else {
        push({ variant: 'error', title: 'Delete failed. See console for details.' });
        console.error('[TemplatesAdminPage] delete error', err);
      }
    }
  };

  const allCategories = categoriesQuery.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        title="Templates"
        subtitle="Manage all templates across platform and org scopes."
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label="Search by name"
          placeholder="Search by name…"
          value={nameSearch}
          onChange={(e) => setNameSearch(e.target.value)}
          className="max-w-xs"
        />

        {/* Scope filter */}
        <div className="flex gap-1" role="group" aria-label="Scope filter">
          {(['ALL', 'PLATFORM', 'ORG'] as ScopeFilter[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScopeFilter(s)}
              aria-pressed={scopeFilter === s}
              className={[
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                scopeFilter === s
                  ? 'bg-primary text-primary-fg'
                  : 'bg-muted text-muted-fg hover:text-fg',
              ].join(' ')}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Category filter */}
        {allCategories.length > 0 && (
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-border bg-background px-2 py-1 text-xs text-fg"
          >
            <option value="">All categories</option>
            {allCategories.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        )}

        {/* Show archived toggle */}
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-fg">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded"
          />
          Show archived
        </label>
      </div>

      {/* Table */}
      {listQuery.isLoading ? (
        <div className="text-sm text-muted-fg">Loading templates…</div>
      ) : listQuery.isError ? (
        <div className="text-sm text-destructive">Failed to load templates.</div>
      ) : visible.length === 0 ? (
        <div className="text-sm text-muted-fg">No templates match the current filters.</div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="min-w-full text-xs">
            <thead className="bg-muted text-left text-muted-fg">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Scope</th>
                <th className="px-3 py-2 font-medium">Organization</th>
                <th className="px-3 py-2 font-medium">Categories</th>
                <th className="px-3 py-2 font-medium">Archived?</th>
                <th className="px-3 py-2 font-medium">Created At</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-background">
              {visible.map((row) => (
                <tr
                  key={row.templateId}
                  className={row.archivedAt ? 'opacity-50' : undefined}
                >
                  <td className="max-w-[200px] truncate px-3 py-2 font-medium text-fg">
                    {row.icon && <span className="mr-1">{row.icon}</span>}
                    {row.name}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={[
                        'rounded-full px-2 py-0.5 text-[11px] font-medium',
                        row.scope === TemplateScopeENUM.PLATFORM
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-emerald-100 text-emerald-700',
                      ].join(' ')}
                    >
                      {row.scope}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-fg">
                    {row.organizationId ?? '—'}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {row.categories.length === 0
                        ? <span className="text-muted-fg">—</span>
                        : row.categories.map((c) => (
                            <CategoryChip
                              key={c.categoryId}
                              name={c.name}
                              icon={c.icon}
                              color={c.color}
                            />
                          ))}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {row.archivedAt ? (
                      <span className="text-amber-600">Yes</span>
                    ) : (
                      <span className="text-muted-fg">No</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-fg">
                    {new Date(row.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/admin/templates/${row.templateId}/edit`}
                        className="inline-flex items-center justify-center rounded-md border border-input bg-background p-1.5 text-zinc-700 transition-colors hover:text-emerald-600"
                        aria-label="Edit template canvas"
                        title="Edit canvas"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditing(row)}
                      >
                        Edit meta
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleArchiveToggle(row)}
                        disabled={archive.isPending || unarchive.isPending}
                      >
                        {row.archivedAt ? 'Unarchive' : 'Archive'}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void handleDelete(row)}
                        disabled={deleteMutation.isPending}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <EditTemplateDialog
        row={editing}
        categories={allCategories}
        onClose={() => setEditing(null)}
        onSave={handleSave}
        isSaving={patch.isPending}
      />
    </div>
  );
}
