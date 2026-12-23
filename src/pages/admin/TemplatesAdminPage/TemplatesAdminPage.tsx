import { useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import {
  PageHeader,
  SecondaryButton,
  DeleteButton,
  AppLink,
  Input,
  Checkbox,
  Select,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  Badge,
  LoadingState,
  EmptyState,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { usePatchTemplate } from '@/api/templates/usePatchTemplate';
import { useArchiveTemplate } from '@/api/templates/useArchiveTemplate';
import { useUnarchiveTemplate } from '@/api/templates/useUnarchiveTemplate';
import { useDeleteTemplate } from '@/api/templates/useDeleteTemplate';
import { useListCategories } from '@/api/categories/useListCategories';
import { useAlertStore } from '@/stores/alertStore';
import { TemplateScopeENUM } from '@/api/templates/types';
import { TemplateStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { TemplateRowDTO, PatchTemplateDTO } from '@/api/templates/types';
import type { AxiosError } from 'axios';
import type { HardDeleteConflictDTO } from '@/api/templates/types';
import { CATEGORY_PALETTE } from '@/modals/TemplatesCatalogModal/categoryPalette';
import { EditTemplateDialog } from './EditTemplateDialog';

const DEV = import.meta.env.DEV;

type ScopeFilter = 'ALL' | 'PLATFORM' | 'ORG';

// WEB-XUX-009: the filter chips and scope badge used to render the raw
// ScopeFilter/TemplateScopeENUM token ('ALL'/'PLATFORM'/'ORG') directly,
// bypassing i18n — the eslint i18next markupOnly rule doesn't catch these
// since they're JSX expressions, not string literals.
//
// This is the FILTER map only — it deliberately stays 'ALL'|'PLATFORM'|'ORG'.
// The legacy list (useListTemplates) excludes scope=COMMUNITY rows entirely
// (Task 7 of the community-templates plan), so a COMMUNITY filter chip would
// never have anything to show. Per-ROW scope labels use ROW_SCOPE_LABEL_KEY
// below, which is exhaustive over TemplateScopeENUM.
const SCOPE_LABEL_KEY: Record<ScopeFilter, string> = {
  ALL: 'templates.scope.all',
  PLATFORM: 'templates.scope.platform',
  ORG: 'templates.scope.org',
};

// Row-level scope label/badge — exhaustive over TemplateScopeENUM (unlike the
// filter map above). shared-dto 0.0.198 widened TemplateScopeENUM with
// COMMUNITY; the legacy list never actually returns a COMMUNITY row today, but
// row.scope's static type is the full enum, so this must cover every member
// for tsc, not just the two the list can currently produce.
const ROW_SCOPE_LABEL_KEY: Record<TemplateScopeENUM, string> = {
  [TemplateScopeENUM.PLATFORM]: 'templates.scope.platform',
  [TemplateScopeENUM.ORG]: 'templates.scope.org',
  [TemplateScopeENUM.COMMUNITY]: 'templates.scope.community',
};

const ROW_SCOPE_BADGE_COLOR: Record<TemplateScopeENUM, 'indigo' | 'emerald' | 'purple'> = {
  [TemplateScopeENUM.PLATFORM]: 'indigo',
  [TemplateScopeENUM.ORG]: 'emerald',
  [TemplateScopeENUM.COMMUNITY]: 'purple',
};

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
  const { t } = useTranslation('admin');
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
      if (!showArchived && r.status === TemplateStatusENUM.ARCHIVED) return false;
      if (categoryFilter && !r.categories.some((c) => c.categoryId === categoryFilter)) return false;
      if (nameSearch && !r.name.toLowerCase().includes(nameSearch.toLowerCase())) return false;
      return true;
    });
  }, [listQuery.data, scopeFilter, showArchived, categoryFilter, nameSearch]);

  const handleSave = async (templateId: string, body: PatchTemplateDTO) => {
    // web-31-F2: mutateAsync re-throws on failure; the hook's own onError fires
    // the error toast (exactly once — the global MutationCache skips hooks that
    // define their own onError). The catch here only handles non-toast cleanup.
    try {
      await patch.mutateAsync({ templateId, body });
      setEditing(null);
      push({ variant: 'success', title: t('templates.saved') });
    } catch (err) {
      // Error toast already pushed by usePatchTemplate.onError — do not push again.
      if (DEV) console.error('[TemplatesAdminPage] save error', err);
    }
  };

  const handleArchiveToggle = async (row: TemplateRowDTO) => {
    // web-31-F2: error toast handled by useArchiveTemplate/useUnarchiveTemplate.onError.
    try {
      if (row.status === TemplateStatusENUM.ARCHIVED) {
        await unarchive.mutateAsync(row.templateId);
        push({ variant: 'success', title: t('templates.unarchived', { name: row.name }) });
      } else {
        await archive.mutateAsync(row.templateId);
        push({ variant: 'success', title: t('templates.archivedMsg', { name: row.name }) });
      }
    } catch (err) {
      // Error toast already pushed by useArchiveTemplate/useUnarchiveTemplate.onError.
      if (DEV) console.error('[TemplatesAdminPage] archive toggle error', err);
    }
  };

  const handleDelete = async (row: TemplateRowDTO) => {
    const confirmed = window.confirm(
      t('templates.hardDeleteConfirm', { name: row.name }),
    );
    if (!confirmed) return;
    try {
      await deleteMutation.mutateAsync(row.templateId);
      push({ variant: 'success', title: t('templates.deleted', { name: row.name }) });
    } catch (err) {
      const axiosErr = err as AxiosError<HardDeleteConflictDTO>;
      const ids = axiosErr.response?.data?.referencingFlowIds;
      if (axiosErr.response?.status === 409 && ids && ids.length > 0) {
        push({
          variant: 'error',
          title: t('templates.cannotDelete'),
          description: ids.join(', '),
          ttl: 8000,
        });
      } else {
        push({ variant: 'error', title: t('templates.deleteFailed'), description: refusalReasonOf(err, t) });
        if (DEV) console.error('[TemplatesAdminPage] delete error', err);
      }
    }
  };

  const allCategories = categoriesQuery.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        title={t('templates.pageTitle')}
        description={t('templates.pageSubtitle')}
      />

      {/* Toolbar */}
      <div role="search" className="flex flex-wrap items-center gap-3">
        <Input
          aria-label={t('templates.searchAriaLabel')}
          placeholder={t('templates.searchPlaceholder')}
          value={nameSearch}
          onChange={(e) => setNameSearch(e.target.value)}
          className="max-w-xs"
        />

        {/* Scope filter */}
        <div className="flex gap-1" role="group" aria-label={t('templates.scopeFilterAriaLabel')}>
          {(['ALL', 'PLATFORM', 'ORG'] as ScopeFilter[]).map((s) => (
            // eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control; no Catalyst intent equivalent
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
              {t(SCOPE_LABEL_KEY[s])}
            </button>
          ))}
        </div>

        {/* Category filter */}
        {allCategories.length > 0 && (
          <Select
            className="sm:max-w-[12rem]"
            aria-label={t('templates.categoryFilterAriaLabel')}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">{t('templates.allCategories')}</option>
            {allCategories.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.icon} {c.name}
              </option>
            ))}
          </Select>
        )}

        {/* Show archived toggle */}
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-fg">
          <Checkbox
            checked={showArchived}
            onChange={(checked) => setShowArchived(checked)}
          />
          {t('templates.showArchived')}
        </label>
      </div>

      {/* Table */}
      <RefreshFailed query={listQuery} />
      {listQuery.isLoading ? (
        <LoadingState label={t('templates.loadingTemplates')} />
      ) : listQuery.isError && !listQuery.data ? (
        <LoadFailed query={listQuery} title={t('templates.failedToLoad')} />
      ) : visible.length === 0 ? (
        <EmptyState title={t('templates.noMatch')} />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('templates.column.name')}</TableHeader>
                <TableHeader>{t('templates.column.scope')}</TableHeader>
                <TableHeader>{t('templates.column.organization')}</TableHeader>
                <TableHeader>{t('templates.column.categories')}</TableHeader>
                <TableHeader>{t('templates.column.archived')}</TableHeader>
                <TableHeader>{t('templates.column.createdAt')}</TableHeader>
                <TableHeader>{t('templates.column.actions')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((row) => (
                <TableRow
                  key={row.templateId}
                  className={row.status === TemplateStatusENUM.ARCHIVED ? 'opacity-50' : undefined}
                >
                  <TableCell className="max-w-[200px] truncate font-medium">
                    {row.icon && <span className="mr-1">{row.icon}</span>}
                    {row.name}
                  </TableCell>
                  <TableCell>
                    <Badge color={ROW_SCOPE_BADGE_COLOR[row.scope]}>
                      {t(ROW_SCOPE_LABEL_KEY[row.scope])}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-fg">
                    {row.organizationId ?? '—'}
                  </TableCell>
                  <TableCell>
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
                  </TableCell>
                  <TableCell>
                    {row.status === TemplateStatusENUM.ARCHIVED ? (
                      <span className="text-amber-600">{t('templates.archived.yes')}</span>
                    ) : (
                      <span className="text-muted-fg">{t('templates.archived.no')}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-fg">
                    {new Date(row.createdAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <AppLink
                        href={`/admin/templates/${row.templateId}/edit`}
                        aria-label={t('templates.editCanvas')}
                        title={t('templates.editCanvasTitle')}
                        className="inline-flex items-center justify-center rounded-md border border-input bg-background p-1.5 text-zinc-700 transition-colors hover:text-emerald-600"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </AppLink>
                      <SecondaryButton
                        onClick={() => setEditing(row)}
                      >
                        {t('templates.editMeta')}
                      </SecondaryButton>
                      <SecondaryButton
                        onClick={() => void handleArchiveToggle(row)}
                        disabled={archive.isPending || unarchive.isPending}
                      >
                        {row.status === TemplateStatusENUM.ARCHIVED ? t('templates.unarchive') : t('templates.archive')}
                      </SecondaryButton>
                      <DeleteButton
                        onClick={() => void handleDelete(row)}
                        disabled={deleteMutation.isPending}
                      >
                        {t('common:actions.delete')}
                      </DeleteButton>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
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
