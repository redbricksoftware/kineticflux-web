import type { ReactNode, Key } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export interface DataTableColumn<T> {
  key: string;
  label: ReactNode;
  className?: string;
  render?: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => Key;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  selectedKeys?: Set<Key>;
  onToggleRow?: (row: T) => void;
  emptyState?: ReactNode;
  isLoading?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  selectable,
  selectedKeys,
  onToggleRow,
  emptyState,
  isLoading,
}: DataTableProps<T>) {
  const { t } = useTranslation('common');
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <table className="w-full text-sm">
        <thead className="bg-muted text-left text-xs text-muted-fg">
          <tr>
            {selectable && <th className="w-10 px-3 py-2" />}
            {columns.map((c) => (
              <th key={c.key} className={cn('px-3 py-2 font-medium', c.className)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (selectable ? 1 : 0)}
                className="px-3 py-10 text-center text-sm text-muted-fg"
              >
                {isLoading ? t('status.loading') : emptyState ?? t('table.noResults')}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const k = rowKey(row);
              const checked = selectedKeys?.has(k) ?? false;
              return (
                <tr
                  key={String(k)}
                  data-testid="datatable-row"
                  className={cn(
                    'border-t border-border',
                    onRowClick && 'cursor-pointer hover:bg-muted',
                  )}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {selectable && (
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleRow?.(row)}
                        aria-label={t('table.selectRow')}
                      />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className={cn('px-3 py-2 align-middle', c.className)}>
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
