import type { ReactNode, Key } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';
import { Text } from '@/components/catalyst/text';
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
    <Table>
      <TableHead>
        <TableRow>
          {selectable && <TableHeader className="w-10" />}
          {columns.map((c) => (
            <TableHeader key={c.key} className={c.className}>
              {c.label}
            </TableHeader>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={columns.length + (selectable ? 1 : 0)}>
              <div className="py-6 text-center">
                {isLoading ? (
                  <Text>{t('status.loading')}</Text>
                ) : emptyState ? (
                  emptyState
                ) : (
                  <Text>{t('table.noResults')}</Text>
                )}
              </div>
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => {
            const k = rowKey(row);
            const checked = selectedKeys?.has(k) ?? false;
            return (
              <TableRow
                key={String(k)}
                data-testid="datatable-row"
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(onRowClick ? 'cursor-pointer' : undefined)}
              >
                {selectable && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleRow?.(row)}
                      aria-label={t('table.selectRow')}
                    />
                  </TableCell>
                )}
                {columns.map((c) => (
                  <TableCell key={c.key} className={c.className}>
                    {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                  </TableCell>
                ))}
              </TableRow>
            );
          })
        )}
      </TableBody>
    </Table>
  );
}
